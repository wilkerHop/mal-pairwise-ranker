"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Crosshair, Maximize2, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import {
  clampCameraZoom,
  computeBoundsForNodes,
  computeFitCamera,
  computeVisibleLabelIds,
  createSpatialIndex,
  hitTestNode,
  queryViewportNodes,
  screenToWorld,
  worldToScreen,
  zoomCameraAtPoint,
  type CameraTransform,
  type ConstellationBounds,
  type ConstellationLayoutEdge,
  type ConstellationLayoutNode,
} from "@/core/constellation";
import { useThemeMode } from "@/hooks/use-theme-mode";
import type { AnimeCardDTO } from "@/server/collections/service";
import type { ConstellationCanvasHandle, ConstellationViewMode } from "./types";

interface ConstellationCanvasProps {
  ref?: React.Ref<ConstellationCanvasHandle>;
  collectionId: string;
  nodes: readonly ConstellationLayoutNode[];
  edges: readonly ConstellationLayoutEdge[];
  animeById: ReadonlyMap<string, AnimeCardDTO>;
  bounds: ConstellationBounds;
  orbitRadius: number;
  selectedId: string | null;
  hoveredId: string | null;
  connectedIds: ReadonlySet<string> | null;
  viewMode: ConstellationViewMode;
  showLabels: boolean;
  onSelectNode: (nodeId: string | null) => void;
  onHoverNode: (nodeId: string | null) => void;
  onCameraInteract: () => void;
  onExitFocusMode: () => void;
}

interface Palette {
  readonly bg: string;
  readonly dotColor: string;
  readonly ringStroke: string;
  readonly ringText: string;
  readonly ink: string;
  readonly shadow: string;
  readonly topFill: string;
  readonly topText: string;
  readonly strongFill: string;
  readonly strongText: string;
  readonly chartedFill: string;
  readonly chartedText: string;
  readonly uncomparedFill: string;
  readonly uncomparedStroke: string;
  readonly selectedHalo: string;
  readonly winEdge: string;
  readonly lossEdge: string;
  readonly neutralEdgeRgb: string;
  readonly labelBg: string;
  readonly labelText: string;
  readonly labelBorder: string;
  readonly badgeTopBg: string;
  readonly badgeNormalBg: string;
  readonly badgeText: string;
}

const LIGHT_PALETTE: Palette = {
  bg: "#F4F0EA",
  dotColor: "rgba(0, 0, 0, 0.14)",
  ringStroke: "rgba(0, 0, 0, 0.16)",
  ringText: "rgba(0, 0, 0, 0.45)",
  ink: "#000000",
  shadow: "#000000",
  topFill: "#FFE600",
  topText: "#000000",
  strongFill: "#00F0FF",
  strongText: "#000000",
  chartedFill: "#FFFFFF",
  chartedText: "#000000",
  uncomparedFill: "#E9E3D8",
  uncomparedStroke: "#3F3F46",
  selectedHalo: "#A3E635",
  winEdge: "#15803D",
  lossEdge: "#FF2E93",
  neutralEdgeRgb: "0, 0, 0",
  labelBg: "#FFFFFF",
  labelText: "#000000",
  labelBorder: "#000000",
  badgeTopBg: "#FFE600",
  badgeNormalBg: "#00F0FF",
  badgeText: "#000000",
};

const DARK_PALETTE: Palette = {
  bg: "#111116",
  dotColor: "rgba(245, 242, 235, 0.11)",
  ringStroke: "rgba(228, 223, 213, 0.16)",
  ringText: "rgba(228, 223, 213, 0.45)",
  ink: "#E4DFD5",
  shadow: "#000000",
  topFill: "#FFE600",
  topText: "#09090B",
  strongFill: "#00F0FF",
  strongText: "#09090B",
  chartedFill: "#262632",
  chartedText: "#F5F2EB",
  uncomparedFill: "#323240",
  uncomparedStroke: "#9A9AAE",
  selectedHalo: "#A3E635",
  winEdge: "#A3E635",
  lossEdge: "#FF2E93",
  neutralEdgeRgb: "228, 223, 213",
  labelBg: "#1B1B22",
  labelText: "#F5F2EB",
  labelBorder: "#E4DFD5",
  badgeTopBg: "#FFE600",
  badgeNormalBg: "#00F0FF",
  badgeText: "#09090B",
};

interface ActivePointer {
  x: number;
  y: number;
}

interface CameraAnimation {
  from: CameraTransform;
  to: CameraTransform;
  startTime: number;
  durationMs: number;
}

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function truncateLabel(title: string, maxChars: number): string {
  if (title.length <= maxChars) return title;
  return `${title.slice(0, maxChars - 1)}…`;
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  tipX: number,
  tipY: number,
  angle: number,
  size: number,
  fill: string,
  outline: string
) {
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size * 1.45, -size * 0.65);
  ctx.lineTo(-size * 1.1, 0);
  ctx.lineTo(-size * 1.45, size * 0.65);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = outline;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

export function ConstellationCanvas({
  ref,
  collectionId,
  nodes,
  edges,
  animeById,
  bounds,
  orbitRadius,
  selectedId,
  hoveredId,
  connectedIds,
  viewMode,
  showLabels,
  onSelectNode,
  onHoverNode,
  onCameraInteract,
  onExitFocusMode,
}: ConstellationCanvasProps) {
  const { isDark } = useThemeMode();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [zoomPercent, setZoomPercent] = useState(100);
  const [isDragging, setIsDragging] = useState(false);

  // Mutable high-frequency render state stored in refs for 60fps zero-re-render panning/zooming
  const cameraRef = useRef<CameraTransform>({ tx: 320, ty: 230, zoom: 0.9 });
  const animationRef = useRef<CameraAnimation | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const initializedCollectionIdRef = useRef<string | null>(null);

  // Pointer & touch gesture tracking
  const activePointersRef = useRef<Map<number, ActivePointer>>(new Map());
  const dragMovedRef = useRef(false);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const pinchStateRef = useRef<{
    distance: number;
    midpoint: { x: number; y: number };
  } | null>(null);

  const nodesById = useMemo(
    () => new Map<string, ConstellationLayoutNode>(nodes.map((n) => [n.id, n])),
    [nodes]
  );

  const spatialIndex = useMemo(() => createSpatialIndex(nodes, 72), [nodes]);

  const highlightId = viewMode === "focus" ? selectedId : (hoveredId ?? selectedId);

  const palette = isDark ? DARK_PALETTE : LIGHT_PALETTE;

  // Store latest render inputs in a ref so the rAF loop always draws fresh state without rebinding listeners
  const renderStateRef = useRef({
    nodes,
    edges,
    nodesById,
    animeById,
    spatialIndex,
    orbitRadius,
    selectedId,
    hoveredId,
    highlightId,
    connectedIds,
    viewMode,
    showLabels,
    palette,
    viewportSize,
  });

  useEffect(() => {
    renderStateRef.current = {
      nodes,
      edges,
      nodesById,
      animeById,
      spatialIndex,
      orbitRadius,
      selectedId,
      hoveredId,
      highlightId,
      connectedIds,
      viewMode,
      showLabels,
      palette,
      viewportSize,
    };
  }, [
    animeById,
    connectedIds,
    edges,
    highlightId,
    hoveredId,
    nodes,
    nodesById,
    orbitRadius,
    palette,
    selectedId,
    showLabels,
    spatialIndex,
    viewMode,
    viewportSize,
  ]);

  const drawFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const state = renderStateRef.current;
    const { width, height } = state.viewportSize;
    if (width <= 0 || height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(width * dpr);
    const targetH = Math.round(height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const cam = cameraRef.current;
    const p = state.palette;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Neo-Brutalist Manga Zine paper backdrop
    ctx.fillStyle = p.bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle parallax halftone zine dot grid
    const gridStep = Math.max(16, Math.min(34, 22 * Math.sqrt(cam.zoom)));
    const offsetX = ((cam.tx % gridStep) + gridStep) % gridStep;
    const offsetY = ((cam.ty % gridStep) + gridStep) % gridStep;
    ctx.fillStyle = p.dotColor;
    for (let x = offsetX; x < width; x += gridStep) {
      for (let y = offsetY; y < height; y += gridStep) {
        ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
      }
    }

    // Compute visible world bounds for viewport culling
    const topLeftWorld = screenToWorld(0, 0, cam);
    const bottomRightWorld = screenToWorld(width, height, cam);
    const minWX = topLeftWorld.x;
    const minWY = topLeftWorld.y;
    const maxWX = bottomRightWorld.x;
    const maxWY = bottomRightWorld.y;

    // 2. Tactical concentric rank-zone orbit guides (drawn in world space)
    const centerScreen = worldToScreen(0, 0, cam);
    const guideRadii = [
      state.orbitRadius * 0.34,
      state.orbitRadius * 0.68,
      state.orbitRadius,
    ];
    ctx.save();
    ctx.strokeStyle = p.ringStroke;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([5, 6]);
    for (const r of guideRadii) {
      const sr = r * cam.zoom;
      if (sr > 24 && sr < Math.max(width, height) * 3) {
        ctx.beginPath();
        ctx.arc(centerScreen.x, centerScreen.y, sr, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.setLineDash([]);

    // Crisp mono zone watermark on top of outer orbit ring
    if (state.orbitRadius * cam.zoom > 95) {
      ctx.font = '700 9px "Space Mono", ui-monospace, monospace';
      ctx.fillStyle = p.ringText;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(
        "TOP CORE",
        centerScreen.x,
        centerScreen.y - state.orbitRadius * 0.34 * cam.zoom - 4
      );
      ctx.fillText(
        "CHARTED ORBIT",
        centerScreen.x,
        centerScreen.y - state.orbitRadius * cam.zoom - 4
      );
    }
    ctx.restore();

    // 3. Edges with viewport culling + batched fast-path for thousands of neutral edges
    const isFocusOnly = state.viewMode === "focus" && state.connectedIds !== null;
    const neutralAlpha =
      state.highlightId !== null
        ? 0.06
        : state.edges.length > 600
          ? 0.09
          : state.edges.length > 220
            ? 0.16
            : state.edges.length > 80
              ? 0.24
              : 0.34;

    const highlightedWinEdges: Array<{
      sx: number;
      sy: number;
      cx: number;
      cy: number;
      tx: number;
      ty: number;
      targetRadius: number;
    }> = [];
    const highlightedLossEdges: Array<{
      sx: number;
      sy: number;
      cx: number;
      cy: number;
      tx: number;
      ty: number;
      targetRadius: number;
    }> = [];
    const neutralArrows: Array<{
      tipX: number;
      tipY: number;
      angle: number;
    }> = [];

    const drawNeutralArrowheads =
      state.highlightId === null && state.edges.length <= 160 && cam.zoom >= 0.72;
    const edgeMargin = 80;

    // Single batched path for all non-highlighted visible edges (handles 5,000+ edges in ~1ms)
    if (!isFocusOnly) {
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = `rgba(${p.neutralEdgeRgb}, ${neutralAlpha})`;
      ctx.lineWidth = Math.max(0.85, Math.min(1.6, 1.15 * Math.sqrt(cam.zoom)));

      for (let i = 0; i < state.edges.length; i += 1) {
        const edge = state.edges[i]!;
        const source = state.nodesById.get(edge.winnerId);
        const target = state.nodesById.get(edge.loserId);
        if (!source || !target) continue;

        const isWin = state.highlightId !== null && edge.winnerId === state.highlightId;
        const isLoss = state.highlightId !== null && edge.loserId === state.highlightId;

        // Viewport bounding-box culling for edges
        const eMinX = Math.min(source.x, target.x) - edgeMargin;
        const eMaxX = Math.max(source.x, target.x) + edgeMargin;
        const eMinY = Math.min(source.y, target.y) - edgeMargin;
        const eMaxY = Math.max(source.y, target.y) + edgeMargin;
        if (eMaxX < minWX || eMinX > maxWX || eMaxY < minWY || eMinY > maxWY) {
          continue;
        }

        const sp = worldToScreen(source.x, source.y, cam);
        const tp = worldToScreen(target.x, target.y, cam);
        const mx = (sp.x + tp.x) / 2;
        const my = (sp.y + tp.y) / 2;
        const dx = tp.x - sp.x;
        const dy = tp.y - sp.y;
        const cx = mx - dy * 0.08;
        const cy = my + dx * 0.08;

        if (isWin) {
          highlightedWinEdges.push({
            sx: sp.x,
            sy: sp.y,
            cx,
            cy,
            tx: tp.x,
            ty: tp.y,
            targetRadius: Math.max(6, target.radius * cam.zoom),
          });
          continue;
        }
        if (isLoss) {
          highlightedLossEdges.push({
            sx: sp.x,
            sy: sp.y,
            cx,
            cy,
            tx: tp.x,
            ty: tp.y,
            targetRadius: Math.max(6, target.radius * cam.zoom),
          });
          continue;
        }

        ctx.moveTo(sp.x, sp.y);
        ctx.quadraticCurveTo(cx, cy, tp.x, tp.y);

        if (drawNeutralArrowheads) {
          const dist = Math.hypot(tp.x - cx, tp.y - cy) || 1;
          const stopDist = Math.max(6, target.radius * cam.zoom) + 5;
          if (dist > stopDist + 6) {
            const angle = Math.atan2(tp.y - cy, tp.x - cx);
            neutralArrows.push({
              tipX: tp.x - Math.cos(angle) * stopDist,
              tipY: tp.y - Math.sin(angle) * stopDist,
              angle,
            });
          }
        }
      }
      ctx.stroke();

      for (const arrow of neutralArrows) {
        drawArrowHead(
          ctx,
          arrow.tipX,
          arrow.tipY,
          arrow.angle,
          4.5,
          `rgba(${p.neutralEdgeRgb}, 0.55)`,
          "transparent"
        );
      }
      ctx.restore();
    } else if (state.highlightId !== null) {
      // Focus-only mode: collect only the edges connected to the highlighted star
      for (let i = 0; i < state.edges.length; i += 1) {
        const edge = state.edges[i]!;
        const isWin = edge.winnerId === state.highlightId;
        const isLoss = edge.loserId === state.highlightId;
        if (!isWin && !isLoss) continue;
        const source = state.nodesById.get(edge.winnerId);
        const target = state.nodesById.get(edge.loserId);
        if (!source || !target) continue;

        const sp = worldToScreen(source.x, source.y, cam);
        const tp = worldToScreen(target.x, target.y, cam);
        const mx = (sp.x + tp.x) / 2;
        const my = (sp.y + tp.y) / 2;
        const dx = tp.x - sp.x;
        const dy = tp.y - sp.y;
        const item = {
          sx: sp.x,
          sy: sp.y,
          cx: mx - dy * 0.1,
          cy: my + dx * 0.1,
          tx: tp.x,
          ty: tp.y,
          targetRadius: Math.max(6, target.radius * cam.zoom),
        };
        if (isWin) highlightedWinEdges.push(item);
        else highlightedLossEdges.push(item);
      }
    }

    // Draw highlighted Win & Loss directional edges with crisp ink casing & arrowheads
    const drawHighlightedGroup = (
      group: typeof highlightedWinEdges,
      color: string
    ) => {
      if (group.length === 0) return;
      ctx.save();
      ctx.lineCap = "round";
      for (const e of group) {
        // Ink casing for crisp Neo-Brutalist contrast
        ctx.beginPath();
        ctx.moveTo(e.sx, e.sy);
        ctx.quadraticCurveTo(e.cx, e.cy, e.tx, e.ty);
        ctx.strokeStyle = p.shadow;
        ctx.lineWidth = 4.2;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(e.sx, e.sy);
        ctx.quadraticCurveTo(e.cx, e.cy, e.tx, e.ty);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.4;
        ctx.stroke();

        const angle = Math.atan2(e.ty - e.cy, e.tx - e.cx);
        const stopDist = e.targetRadius + 6;
        const tipX = e.tx - Math.cos(angle) * stopDist;
        const tipY = e.ty - Math.sin(angle) * stopDist;
        drawArrowHead(ctx, tipX, tipY, angle, 7.5, color, p.shadow);
      }
      ctx.restore();
    };

    drawHighlightedGroup(highlightedWinEdges, p.winEdge);
    drawHighlightedGroup(highlightedLossEdges, p.lossEdge);

    // 4. Viewport-culled Nodes drawn with Neo-Brutalist thick ink borders & hard offset shadows
    const viewportNodes = queryViewportNodes(
      state.spatialIndex,
      minWX,
      minWY,
      maxWX,
      maxWY,
      64
    );

    const visibleNodes = isFocusOnly
      ? viewportNodes.filter((n) => state.connectedIds!.has(n.id))
      : viewportNodes;

    // Draw dimmed/background nodes first, then connected/selected/hovered nodes on top
    const orderedNodes = [...visibleNodes].sort((a, b) => {
      const layer = (n: ConstellationLayoutNode): number => {
        if (n.id === state.hoveredId) return 4;
        if (n.id === state.selectedId) return 3;
        if (state.connectedIds?.has(n.id)) return 2;
        if (n.compared) return 1;
        return 0;
      };
      return layer(a) - layer(b);
    });

    for (const node of orderedNodes) {
      const pos = worldToScreen(node.x, node.y, cam);
      const isSelected = node.id === state.selectedId;
      const isHovered = node.id === state.hoveredId;
      const isConnected = state.connectedIds ? state.connectedIds.has(node.id) : true;
      const isTopThree = node.rankPosition !== null && node.rankPosition <= 3;

      const baseRadius = Math.max(
        node.compared ? 5.5 : 4,
        Math.min(24, node.radius * Math.pow(cam.zoom, 0.72))
      );
      const drawRadius = baseRadius + (isSelected ? 3.5 : isHovered ? 2.2 : 0);

      ctx.save();
      ctx.globalAlpha = state.connectedIds && !isConnected ? 0.2 : 1;

      // Selection / Hover Acid-Lime Neo-Brutalist outer halo
      if (isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, drawRadius + 6, 0, Math.PI * 2);
        ctx.fillStyle = p.selectedHalo;
        ctx.fill();
        ctx.strokeStyle = p.ink;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Hard offset shadow (+2.5px, +2.5px)
      if (node.compared || isSelected || isHovered) {
        ctx.beginPath();
        ctx.arc(pos.x + 2.5, pos.y + 2.5, drawRadius, 0, Math.PI * 2);
        ctx.fillStyle = p.shadow;
        ctx.fill();
      }

      // Main node body
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, drawRadius, 0, Math.PI * 2);
      if (!node.compared) {
        ctx.fillStyle = p.uncomparedFill;
      } else if (isTopThree) {
        ctx.fillStyle = p.topFill;
      } else if (node.winRate >= 0.5) {
        ctx.fillStyle = p.strongFill;
      } else {
        ctx.fillStyle = p.chartedFill;
      }
      ctx.fill();

      ctx.strokeStyle = node.compared || isSelected || isHovered ? p.ink : p.uncomparedStroke;
      ctx.lineWidth = isSelected || isHovered ? 2.6 : node.compared ? 2 : 1.4;
      if (!node.compared && !isSelected && !isHovered) {
        ctx.setLineDash([3, 2]);
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw crisp rank numeral inside large / top-ranked nodes
      if (node.rankPosition !== null && drawRadius >= 10) {
        ctx.font = `900 ${Math.round(Math.min(11, drawRadius * 0.85))}px "Space Mono", ui-monospace, monospace`;
        ctx.fillStyle = isTopThree
          ? p.topText
          : node.winRate >= 0.5
            ? p.strongText
            : p.chartedText;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(node.rankPosition), pos.x, pos.y + 0.5);
      }

      ctx.restore();
    }

    // 5. LOD + Collision-Culled Neo-Brutalist Sticker Labels
    if (state.showLabels && visibleNodes.length > 0) {
      ctx.save();
      ctx.font = '700 10.5px "Space Mono", ui-monospace, monospace';

      const maxChars = width < 480 ? 15 : 20;
      const labelVisibleIds = computeVisibleLabelIds(visibleNodes, {
        camera: cam,
        viewportWidth: width,
        viewportHeight: height,
        selectedId: state.selectedId,
        hoveredId: state.hoveredId,
        connectedIds: state.connectedIds,
        estimateWidth: (node) => {
          const anime = state.animeById.get(node.id);
          const title = truncateLabel(anime?.titleEn ?? node.id, maxChars);
          const rankPrefix = node.rankPosition !== null ? `#${node.rankPosition} ` : "";
          return Math.min(200, (rankPrefix.length + title.length) * 6.6 + 18);
        },
      });

      for (const node of orderedNodes) {
        if (!labelVisibleIds.has(node.id)) continue;
        const anime = state.animeById.get(node.id);
        if (!anime) continue;

        const isPriority = node.id === state.selectedId || node.id === state.hoveredId;
        const pos = worldToScreen(node.x, node.y, cam);
        const screenRadius = Math.max(
          node.compared ? 5.5 : 4,
          Math.min(24, node.radius * Math.pow(cam.zoom, 0.72))
        );

        const rankStr = node.rankPosition !== null ? `#${node.rankPosition}` : "—";
        const titleStr = truncateLabel(anime.titleEn, maxChars);

        ctx.font = '700 10px "Space Mono", ui-monospace, monospace';
        const rankW = ctx.measureText(rankStr).width + 8;
        ctx.font = '700 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
        const titleW = ctx.measureText(titleStr).width + 10;

        const boxH = 21;
        const boxW = Math.round(rankW + titleW);
        const boxX = Math.round(
          Math.max(6, Math.min(width - boxW - 6, pos.x - boxW / 2))
        );
        const boxY = Math.round(pos.y - screenRadius - boxH - (isPriority ? 11 : 7));

        // Hard offset shadow
        ctx.fillStyle = p.shadow;
        ctx.fillRect(boxX + 2, boxY + 2, boxW, boxH);

        // Main label container
        ctx.fillStyle = isPriority ? p.selectedHalo : p.labelBg;
        ctx.fillRect(boxX, boxY, boxW, boxH);

        // Rank chip on left side of sticker
        const isTopThree = node.rankPosition !== null && node.rankPosition <= 3;
        ctx.fillStyle = isTopThree ? p.badgeTopBg : p.badgeNormalBg;
        ctx.fillRect(boxX, boxY, rankW, boxH);

        // Ink border + divider
        ctx.strokeStyle = p.labelBorder;
        ctx.lineWidth = isPriority ? 2 : 1.5;
        ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);
        ctx.beginPath();
        ctx.moveTo(boxX + rankW, boxY);
        ctx.lineTo(boxX + rankW, boxY + boxH);
        ctx.stroke();

        // Rank text
        ctx.font = '700 10px "Space Mono", ui-monospace, monospace';
        ctx.fillStyle = p.badgeText;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(rankStr, boxX + rankW / 2, boxY + boxH / 2 + 0.5);

        // Title text
        ctx.font = '700 10.5px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillStyle = isPriority ? "#09090B" : p.labelText;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(titleStr, boxX + rankW + 5, boxY + boxH / 2 + 0.5);
      }

      ctx.restore();
    }

    ctx.restore();
  }, []);

  const scheduleDraw = useCallback(() => {
    if (rafIdRef.current !== null) return;
    const step = (now: number) => {
      rafIdRef.current = null;
      const anim = animationRef.current;
      if (anim) {
        const t = Math.min(1, (now - anim.startTime) / anim.durationMs);
        const eased = easeOutCubic(t);
        cameraRef.current = {
          tx: anim.from.tx + (anim.to.tx - anim.from.tx) * eased,
          ty: anim.from.ty + (anim.to.ty - anim.from.ty) * eased,
          zoom: anim.from.zoom + (anim.to.zoom - anim.from.zoom) * eased,
        };
        setZoomPercent(Math.round(cameraRef.current.zoom * 100));
        if (t >= 1) {
          animationRef.current = null;
        } else {
          rafIdRef.current = window.requestAnimationFrame(step);
        }
      }
      drawFrame();
    };
    rafIdRef.current = window.requestAnimationFrame(step);
  }, [drawFrame]);

  const animateCameraTo = useCallback(
    (target: CameraTransform, durationMs = 240) => {
      if (durationMs <= 0) {
        animationRef.current = null;
        cameraRef.current = target;
        setZoomPercent(Math.round(target.zoom * 100));
        scheduleDraw();
        return;
      }
      animationRef.current = {
        from: { ...cameraRef.current },
        to: target,
        startTime: performance.now(),
        durationMs,
      };
      scheduleDraw();
    },
    [scheduleDraw]
  );

  // Measure container dynamically via ResizeObserver
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const nextW = Math.max(240, Math.round(rect.width));
      const nextH = Math.max(240, Math.round(rect.height));
      setViewportSize((prev) =>
        prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
      );
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Auto-fit only when a new collection loads (after initial viewport measurement)
  useEffect(() => {
    if (viewportSize.width <= 0 || viewportSize.height <= 0) return;
    if (initializedCollectionIdRef.current !== collectionId) {
      initializedCollectionIdRef.current = collectionId;
      const fit = computeFitCamera(bounds, viewportSize.width, viewportSize.height, 42);
      animateCameraTo(fit, 0);
    } else {
      scheduleDraw();
    }
  }, [animateCameraTo, bounds, collectionId, scheduleDraw, viewportSize.height, viewportSize.width]);

  // Trigger redraw whenever visual state changes (selection, hover, labels, theme, mode, edges)
  useEffect(() => {
    scheduleDraw();
  }, [
    connectedIds,
    edges,
    hoveredId,
    isDark,
    nodes,
    scheduleDraw,
    selectedId,
    showLabels,
    viewMode,
    viewportSize,
  ]);

  // Cancel rAF on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  // Non-passive wheel listener for smooth focal-point cursor zooming without scrolling the page
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      animationRef.current = null;
      const rect = canvas.getBoundingClientRect();
      const sx = event.clientX - rect.left;
      const sy = event.clientY - rect.top;
      const factor = event.deltaY < 0 ? 1.14 : 0.88;
      const next = zoomCameraAtPoint(cameraRef.current, cameraRef.current.zoom * factor, sx, sy);
      cameraRef.current = next;
      setZoomPercent(Math.round(next.zoom * 100));
      onCameraInteract();
      scheduleDraw();
    };

    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [onCameraInteract, scheduleDraw]);

  // Imperative camera controls exposed to parent workspace (Search jump, Fit, Focus Neighborhood)
  useImperativeHandle(
    ref,
    () => ({
      fitAll() {
        const { width, height } = renderStateRef.current.viewportSize;
        const fit = computeFitCamera(bounds, width, height, 42);
        animateCameraTo(fit, 240);
      },
      fitNodes(nodeIds: ReadonlySet<string>) {
        const subset = nodes.filter((n) => nodeIds.has(n.id));
        if (subset.length === 0) return;
        const { width, height } = renderStateRef.current.viewportSize;
        const subsetBounds = computeBoundsForNodes(subset);
        const fit = computeFitCamera(subsetBounds, width, height, 58);
        animateCameraTo(fit, 260);
      },
      focusNode(nodeId: string, minZoom = 1.25) {
        const target = nodesById.get(nodeId);
        if (!target) return;
        const { width, height } = renderStateRef.current.viewportSize;
        const nextZoom = clampCameraZoom(Math.max(cameraRef.current.zoom, minZoom));
        animateCameraTo(
          {
            zoom: nextZoom,
            tx: width / 2 - target.x * nextZoom,
            ty: height / 2 - target.y * nextZoom,
          },
          260
        );
      },
      zoomBy(factor: number) {
        const { width, height } = renderStateRef.current.viewportSize;
        const next = zoomCameraAtPoint(
          cameraRef.current,
          cameraRef.current.zoom * factor,
          width / 2,
          height / 2
        );
        animateCameraTo(next, 160);
      },
      resetView() {
        const { width, height } = renderStateRef.current.viewportSize;
        const fit = computeFitCamera(bounds, width, height, 42);
        animateCameraTo(fit, 220);
      },
    }),
    [animateCameraTo, bounds, nodes, nodesById]
  );

  function getLocalPoint(event: React.PointerEvent<HTMLCanvasElement>): ActivePointer {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    animationRef.current = null;
    const pt = getLocalPoint(event);
    activePointersRef.current.set(event.pointerId, pt);

    if (activePointersRef.current.size === 1) {
      dragStartRef.current = pt;
      dragMovedRef.current = false;
      pinchStateRef.current = null;
      setIsDragging(true);
    } else if (activePointersRef.current.size === 2) {
      const pts = [...activePointersRef.current.values()];
      const a = pts[0]!;
      const b = pts[1]!;
      dragMovedRef.current = true;
      pinchStateRef.current = {
        distance: Math.hypot(b.x - a.x, b.y - a.y) || 1,
        midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      };
    }
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const pt = getLocalPoint(event);

    if (activePointersRef.current.has(event.pointerId)) {
      const prev = activePointersRef.current.get(event.pointerId)!;
      activePointersRef.current.set(event.pointerId, pt);

      if (activePointersRef.current.size === 2 && pinchStateRef.current) {
        const pts = [...activePointersRef.current.values()];
        const a = pts[0]!;
        const b = pts[1]!;
        const nextDist = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nextMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };

        const scaleFactor = nextDist / pinchStateRef.current.distance;
        const dx = nextMid.x - pinchStateRef.current.midpoint.x;
        const dy = nextMid.y - pinchStateRef.current.midpoint.y;

        const panned: CameraTransform = {
          ...cameraRef.current,
          tx: cameraRef.current.tx + dx,
          ty: cameraRef.current.ty + dy,
        };
        const zoomed = zoomCameraAtPoint(
          panned,
          panned.zoom * scaleFactor,
          nextMid.x,
          nextMid.y
        );
        cameraRef.current = zoomed;
        pinchStateRef.current = { distance: nextDist, midpoint: nextMid };
        setZoomPercent(Math.round(zoomed.zoom * 100));
        onCameraInteract();
        scheduleDraw();
        return;
      }

      if (activePointersRef.current.size === 1) {
        const dx = pt.x - prev.x;
        const dy = pt.y - prev.y;
        const start = dragStartRef.current;
        if (start && Math.hypot(pt.x - start.x, pt.y - start.y) > 5) {
          dragMovedRef.current = true;
        }
        if (dragMovedRef.current) {
          cameraRef.current = {
            ...cameraRef.current,
            tx: cameraRef.current.tx + dx,
            ty: cameraRef.current.ty + dy,
          };
          onCameraInteract();
          scheduleDraw();
        }
      }
      return;
    }

    // Hover hit-testing on mouse pointers
    if (event.pointerType === "mouse") {
      const world = screenToWorld(pt.x, pt.y, cameraRef.current);
      const hit = hitTestNode(spatialIndex, world.x, world.y, cameraRef.current.zoom, 16);
      const nextHover = hit?.id ?? null;
      if (nextHover !== hoveredId) {
        onHoverNode(nextHover);
      }
    }
  }

  function handlePointerUpOrCancel(event: React.PointerEvent<HTMLCanvasElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const pt = getLocalPoint(event);
    const wasSingleTap = activePointersRef.current.size === 1 && !dragMovedRef.current;
    activePointersRef.current.delete(event.pointerId);

    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }
    if (activePointersRef.current.size === 0) {
      setIsDragging(false);
      dragStartRef.current = null;
    }

    if (wasSingleTap && event.type === "pointerup") {
      const world = screenToWorld(pt.x, pt.y, cameraRef.current);
      const hitRadius = event.pointerType === "touch" ? 26 : 18;
      const hit = hitTestNode(spatialIndex, world.x, world.y, cameraRef.current.zoom, hitRadius);
      if (hit) {
        onSelectNode(hit.id);
      } else {
        onSelectNode(null);
      }
    }
  }

  function handleDoubleClick(event: React.MouseEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const world = screenToWorld(
      event.clientX - rect.left,
      event.clientY - rect.top,
      cameraRef.current
    );
    const hit = hitTestNode(spatialIndex, world.x, world.y, cameraRef.current.zoom, 18);
    if (!hit) {
      const { width, height } = renderStateRef.current.viewportSize;
      animateCameraTo(computeFitCamera(bounds, width, height, 42), 240);
      onCameraInteract();
    }
  }

  const focusedAnime = selectedId ? animeById.get(selectedId) : null;

  return (
    <div
      ref={containerRef}
      data-tutorial-id="constellation-stage"
      className="relative h-[54dvh] min-h-[340px] max-h-[540px] w-full overflow-hidden border-[3px] border-black bg-[#F4F0EA] shadow-[4px_4px_0px_#000000] sm:shadow-[6px_6px_0px_#000000] lg:h-[620px] lg:max-h-[680px]"
    >
      <canvas
        ref={canvasRef}
        data-testid="constellation-canvas"
        role="img"
        aria-label={`Interactive constellation graph with ${nodes.length} anime stars and ${edges.length} comparison edges`}
        style={{ touchAction: "none" }}
        className={`block h-full w-full select-none ${
          isDragging ? "cursor-grabbing" : hoveredId ? "cursor-pointer" : "cursor-grab"
        }`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onPointerLeave={() => {
          if (hoveredId !== null) {
            onHoverNode(null);
          }
        }}
        onDoubleClick={handleDoubleClick}
      />

      {/* Top-Left Contextual Banner (Focus mode indicator or Empty edges prompt) */}
      {viewMode === "focus" && focusedAnime ? (
        <div className="pointer-events-none absolute left-2.5 top-2.5 z-10 flex max-w-[calc(100%-20px)] items-center gap-1.5">
          <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-[2px] border-2 border-black bg-[#FFE600] px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-black shadow-[3px_3px_0px_#000000] sm:text-[11px]">
            <Crosshair className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Focus: {focusedAnime.titleEn}</span>
            <button
              type="button"
              onClick={onExitFocusMode}
              className="shrink-0 rounded-[2px] border border-black bg-white px-1.5 py-0.5 text-[10px] text-black hover:bg-[#00F0FF] cursor-pointer"
            >
              Show All
            </button>
          </div>
        </div>
      ) : edges.length === 0 ? (
        <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex justify-center">
          <div className="rounded-[2px] border-2 border-black bg-[#FFE600] px-3 py-1.5 text-center font-mono text-[11px] font-bold text-black shadow-[3px_3px_0px_#000000]">
            No pairwise comparisons yet — start sorting to illuminate win/loss vectors.
          </div>
        </div>
      ) : null}

      {/* Bottom-Left Compact Scale + Perf Readout */}
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 hidden items-center gap-1.5 sm:flex">
        <span className="rounded-[2px] border-2 border-black bg-white px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-black shadow-[2px_2px_0px_#000000]">
          {zoomPercent}%
        </span>
        <span className="rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-black shadow-[2px_2px_0px_#000000]">
          {nodes.length} stars • {edges.length} edges
        </span>
      </div>

      {/* Bottom-Right Neo-Brutalist Camera Control Dock */}
      <div
        data-tutorial-id="constellation-controls"
        className="absolute bottom-2.5 right-2.5 z-10 flex items-center gap-1"
      >
        <button
          type="button"
          onClick={() => {
            const { width, height } = renderStateRef.current.viewportSize;
            const next = zoomCameraAtPoint(
              cameraRef.current,
              cameraRef.current.zoom * 1.28,
              width / 2,
              height / 2
            );
            animateCameraTo(next, 160);
            onCameraInteract();
          }}
          aria-label="Zoom in"
          title="Zoom in"
          data-testid="constellation-zoom-in"
          className="zine-press inline-flex h-8 w-8 items-center justify-center rounded-[2px] border-2 border-black bg-white text-black shadow-[2px_2px_0px_#000000] hover:bg-[#FFE600] cursor-pointer"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            const { width, height } = renderStateRef.current.viewportSize;
            const next = zoomCameraAtPoint(
              cameraRef.current,
              cameraRef.current.zoom * 0.78,
              width / 2,
              height / 2
            );
            animateCameraTo(next, 160);
            onCameraInteract();
          }}
          aria-label="Zoom out"
          title="Zoom out"
          data-testid="constellation-zoom-out"
          className="zine-press inline-flex h-8 w-8 items-center justify-center rounded-[2px] border-2 border-black bg-white text-black shadow-[2px_2px_0px_#000000] hover:bg-[#FFE600] cursor-pointer"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => {
            const { width, height } = renderStateRef.current.viewportSize;
            animateCameraTo(computeFitCamera(bounds, width, height, 42), 220);
            onCameraInteract();
          }}
          aria-label="Fit graph to view"
          title="Fit all stars"
          data-testid="constellation-fit-view"
          className="zine-press inline-flex h-8 items-center gap-1 rounded-[2px] border-2 border-black bg-[#00F0FF] px-2 font-mono text-[10px] font-bold uppercase text-black shadow-[2px_2px_0px_#000000] hover:bg-[#FFE600] cursor-pointer"
        >
          <Maximize2 className="h-3.5 w-3.5" />
          <span>Fit</span>
        </button>
        <button
          type="button"
          onClick={() => {
            const { width, height } = renderStateRef.current.viewportSize;
            animateCameraTo(computeFitCamera(bounds, width, height, 42), 200);
            onSelectNode(null);
            onExitFocusMode();
            onCameraInteract();
          }}
          aria-label="Reset view"
          title="Reset view & selection"
          data-testid="constellation-reset-view"
          className="zine-press inline-flex h-8 w-8 items-center justify-center rounded-[2px] border-2 border-black bg-white text-black shadow-[2px_2px_0px_#000000] hover:bg-[#FF2E93] hover:text-white cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
