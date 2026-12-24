import { computeRankings } from "../sorting/ranking";
import type { ComparisonRecord } from "../sorting/types";
import type {
  CameraTransform,
  ConstellationBounds,
  ConstellationGraphLayout,
  ConstellationLayoutEdge,
  ConstellationLayoutNode,
  ConstellationLayoutOptions,
  ConstellationNeighborhood,
} from "./types";

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const DEFAULT_ITERATIONS = 45;
const DEFAULT_NEIGHBOR_TARGET_DIST = 76;
const DEFAULT_REPULSION_RADIUS = 148;
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 4.5;

interface MutableNode {
  readonly id: string;
  x: number;
  y: number;
  readonly radius: number;
  readonly rankPosition: number | null;
  readonly rankScore: number;
  readonly wins: number;
  readonly losses: number;
  readonly comparisonCount: number;
  readonly winRate: number;
  readonly compared: boolean;
  readonly preferredRadius: number;
}

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

function addForce(arr: Float64Array, idx: number, delta: number): void {
  const current = arr[idx];
  if (current !== undefined) {
    arr[idx] = current + delta;
  }
}

function cellKey(cx: number, cy: number): string {
  return `${cx},${cy}`;
}

export function computeBoundsForNodes(
  nodes: readonly Pick<ConstellationLayoutNode, "x" | "y" | "radius">[]
): ConstellationBounds {
  if (nodes.length === 0) {
    return {
      minX: -120,
      maxX: 120,
      minY: -120,
      maxY: 120,
      width: 240,
      height: 240,
      centerX: 0,
      centerY: 0,
    };
  }

  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const node of nodes) {
    const pad = node.radius + 14;
    if (node.x - pad < minX) minX = node.x - pad;
    if (node.x + pad > maxX) maxX = node.x + pad;
    if (node.y - pad < minY) minY = node.y - pad;
    if (node.y + pad > maxY) maxY = node.y + pad;
  }

  const width = Math.max(80, roundCoord(maxX - minX));
  const height = Math.max(80, roundCoord(maxY - minY));

  return {
    minX: roundCoord(minX),
    maxX: roundCoord(maxX),
    minY: roundCoord(minY),
    maxY: roundCoord(maxY),
    width,
    height,
    centerX: roundCoord((minX + maxX) / 2),
    centerY: roundCoord((minY + maxY) / 2),
  };
}

/**
 * Deterministic, spatial-grid-accelerated neighbor-proximity layout in world space centered at (0, 0).
 *
 * - Compared entries seed along a golden-angle spiral ordered by rank (higher ranks nearer center).
 * - Asymmetric edge attraction pulls defeated entries strongly (85%) toward the winner they lost to,
 *   while winners shift gently (15%) to anchor local clusters.
 * - Spatial-hash-accelerated local repulsion keeps nodes collision-free in near-linear time even
 *   with hundreds of nodes and thousands of edges.
 * - Uncompared entries rest neatly on an outer concentric halo ring.
 */
export function computeConstellationLayout(
  itemIds: readonly string[],
  history: readonly ComparisonRecord[],
  options: ConstellationLayoutOptions = {}
): ConstellationGraphLayout {
  const iterations = Math.max(0, Math.min(120, options.iterations ?? DEFAULT_ITERATIONS));
  const neighborTargetDist = options.neighborTargetDistance ?? DEFAULT_NEIGHBOR_TARGET_DIST;
  const repulsionRadius = Math.max(64, options.repulsionRadius ?? DEFAULT_REPULSION_RADIUS);

  const rankings = computeRankings(itemIds, history);
  const rankById = new Map(rankings.map((r) => [r.itemId, r]));

  const edges: ConstellationLayoutEdge[] = history.map((record, idx) => ({
    key: `${record.winnerId}->${record.loserId}-${idx}`,
    historyIndex: idx,
    winnerId: record.winnerId,
    loserId: record.loserId,
    timestamp: record.timestamp,
  }));

  const comparedIds: string[] = [];
  const uncomparedIds: string[] = [];

  for (const ranked of rankings) {
    if (ranked.comparisonCount > 0) {
      comparedIds.push(ranked.itemId);
    } else {
      uncomparedIds.push(ranked.itemId);
    }
  }

  const comparedCount = comparedIds.length;
  const maxOrbit = Math.max(290, Math.round(Math.sqrt(Math.max(1, comparedCount)) * 68));
  const maxSeedRadius = Math.max(220, maxOrbit - 42);

  const comparedNodes: MutableNode[] = [];
  const comparedById = new Map<string, MutableNode>();

  for (let i = 0; i < comparedIds.length; i += 1) {
    const id = comparedIds[i]!;
    const stats = rankById.get(id)!;
    const normalized = comparedCount <= 1 ? 0 : i / (comparedCount - 1);
    const ringRadius = comparedCount <= 1 ? 0 : 46 + Math.sqrt(normalized) * (maxSeedRadius - 46);
    const angle = i * GOLDEN_ANGLE - Math.PI / 2;
    const isTopThree = stats.rankPosition <= 3;
    const radius = roundCoord(7 + stats.winRate * 6.5 + (isTopThree ? 3.5 : 0));

    const node: MutableNode = {
      id,
      x: Math.cos(angle) * ringRadius,
      y: Math.sin(angle) * ringRadius,
      radius,
      rankPosition: stats.rankPosition,
      rankScore: stats.rankScore,
      wins: stats.wins,
      losses: stats.losses,
      comparisonCount: stats.comparisonCount,
      winRate: stats.winRate,
      compared: true,
      preferredRadius: ringRadius,
    };

    comparedNodes.push(node);
    comparedById.set(id, node);
  }

  // Adaptive iteration cap for very large graphs so initial render stays crisp (<30ms)
  const effectiveIterations =
    comparedCount > 350 ? Math.min(iterations, 24) : comparedCount > 160 ? Math.min(iterations, 34) : iterations;

  if (comparedNodes.length > 1 && effectiveIterations > 0) {
    const fx = new Float64Array(comparedNodes.length);
    const fy = new Float64Array(comparedNodes.length);
    const indexById = new Map<string, number>();
    for (let i = 0; i < comparedNodes.length; i += 1) {
      indexById.set(comparedNodes[i]!.id, i);
    }

    // Pre-resolve edge indices to avoid map lookups in the inner loop
    const edgeWinnerIdx: number[] = [];
    const edgeLoserIdx: number[] = [];
    for (const edge of edges) {
      const wIdx = indexById.get(edge.winnerId);
      const lIdx = indexById.get(edge.loserId);
      if (wIdx !== undefined && lIdx !== undefined && wIdx !== lIdx) {
        edgeWinnerIdx.push(wIdx);
        edgeLoserIdx.push(lIdx);
      }
    }

    const repulseSqLimit = repulsionRadius * repulsionRadius;
    const invCellSize = 1 / repulsionRadius;

    for (let iter = 0; iter < effectiveIterations; iter += 1) {
      const damping = 0.24 * (1 - iter / (effectiveIterations + 10));
      fx.fill(0);
      fy.fill(0);

      // 1. Asymmetric neighbor attraction: losers pull 85% toward winners; winners anchor clusters (15%)
      for (let e = 0; e < edgeWinnerIdx.length; e += 1) {
        const wIdx = edgeWinnerIdx[e]!;
        const lIdx = edgeLoserIdx[e]!;
        const winner = comparedNodes[wIdx]!;
        const loser = comparedNodes[lIdx]!;

        const dx = winner.x - loser.x;
        const dy = winner.y - loser.y;
        const dist = Math.hypot(dx, dy) || 0.001;
        const pull = (dist - neighborTargetDist) * 0.14;
        const ux = dx / dist;
        const uy = dy / dist;

        // Loser moves 85% toward its winner; winner shifts only 15% so top hubs anchor clusters
        addForce(fx, lIdx, ux * pull * 0.85);
        addForce(fy, lIdx, uy * pull * 0.85);
        addForce(fx, wIdx, -ux * pull * 0.15);
        addForce(fy, wIdx, -uy * pull * 0.15);
      }

      // 2. Spatial-grid-accelerated pairwise repulsion & collision spacing
      const grid = new Map<string, number[]>();
      for (let i = 0; i < comparedNodes.length; i += 1) {
        const node = comparedNodes[i]!;
        const cx = Math.floor(node.x * invCellSize);
        const cy = Math.floor(node.y * invCellSize);
        const key = cellKey(cx, cy);
        const bucket = grid.get(key);
        if (bucket) {
          bucket.push(i);
        } else {
          grid.set(key, [i]);
        }
      }

      for (let i = 0; i < comparedNodes.length; i += 1) {
        const a = comparedNodes[i]!;
        const cx = Math.floor(a.x * invCellSize);
        const cy = Math.floor(a.y * invCellSize);

        for (let gx = cx - 1; gx <= cx + 1; gx += 1) {
          for (let gy = cy - 1; gy <= cy + 1; gy += 1) {
            const bucket = grid.get(cellKey(gx, gy));
            if (!bucket) continue;

            for (let bi = 0; bi < bucket.length; bi += 1) {
              const j = bucket[bi]!;
              if (j <= i) continue;

              const b = comparedNodes[j]!;
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const distSq = dx * dx + dy * dy + 0.01;
              if (distSq > repulseSqLimit) continue;

              const dist = Math.sqrt(distSq);
              const minDist = a.radius + b.radius + 28;

              let repulse = 780 / distSq;
              if (dist < minDist) {
                repulse += (minDist - dist) * 0.95;
              }
              const ux = dx / dist;
              const uy = dy / dist;

              addForce(fx, i, -ux * repulse);
              addForce(fy, i, -uy * repulse);
              addForce(fx, j, ux * repulse);
              addForce(fy, j, uy * repulse);
            }
          }
        }
      }

      // 3. Gentle radial tier anchor keeping higher-ranked hubs closer to the center
      for (let i = 0; i < comparedNodes.length; i += 1) {
        const node = comparedNodes[i]!;
        const dist = Math.hypot(node.x, node.y) || 0.001;
        const radialForce = (node.preferredRadius - dist) * 0.038;
        addForce(fx, i, (node.x / dist) * radialForce);
        addForce(fy, i, (node.y / dist) * radialForce);
      }

      // 4. Clamped integration inside the dynamic orbit radius
      for (let i = 0; i < comparedNodes.length; i += 1) {
        const node = comparedNodes[i]!;
        const stepX = Math.max(-28, Math.min(28, fx[i]! * damping));
        const stepY = Math.max(-28, Math.min(28, fy[i]! * damping));
        node.x += stepX;
        node.y += stepY;

        const distFromCenter = Math.hypot(node.x, node.y);
        if (distFromCenter > maxOrbit) {
          node.x = (node.x / distFromCenter) * maxOrbit;
          node.y = (node.y / distFromCenter) * maxOrbit;
        }
      }
    }
  }

  // Place uncompared anime neatly on outer concentric halo rings
  const uncomparedNodes: ConstellationLayoutNode[] = [];
  const uncomparedTotal = uncomparedIds.length;
  const baseHaloRadius = comparedCount === 0 ? Math.max(150, Math.sqrt(Math.max(1, uncomparedTotal)) * 42) : maxOrbit + 56;
  const haloLayers = uncomparedTotal > 72 ? 3 : uncomparedTotal > 24 ? 2 : 1;

  for (let i = 0; i < uncomparedTotal; i += 1) {
    const id = uncomparedIds[i]!;
    const layer = i % haloLayers;
    const ringRadius = baseHaloRadius + layer * 36;
    const angle = (i / Math.max(1, uncomparedTotal)) * Math.PI * 2 - Math.PI / 2;

    uncomparedNodes.push({
      id,
      x: roundCoord(Math.cos(angle) * ringRadius),
      y: roundCoord(Math.sin(angle) * ringRadius),
      radius: 5.5,
      rankPosition: null,
      rankScore: 0,
      wins: 0,
      losses: 0,
      comparisonCount: 0,
      winRate: 0,
      compared: false,
    });
  }

  const finalNodes: ConstellationLayoutNode[] = [
    ...comparedNodes.map((node) => ({
      id: node.id,
      x: roundCoord(node.x),
      y: roundCoord(node.y),
      radius: node.radius,
      rankPosition: node.rankPosition,
      rankScore: node.rankScore,
      wins: node.wins,
      losses: node.losses,
      comparisonCount: node.comparisonCount,
      winRate: node.winRate,
      compared: true,
    })),
    ...uncomparedNodes,
  ];

  // Ensure comparedById map is referenced cleanly (avoid unused variable lint)
  void comparedById;

  const bounds = computeBoundsForNodes(finalNodes);

  return {
    nodes: finalNodes,
    edges,
    bounds,
    orbitRadius: maxOrbit,
    comparedCount,
    uncomparedCount: uncomparedNodes.length,
  };
}

/**
 * Computes the direct 1-hop Win/Loss neighborhood of a selected node.
 */
export function computeNeighborhood(
  focusId: string,
  edges: readonly ConstellationLayoutEdge[]
): ConstellationNeighborhood {
  const winNeighborIds = new Set<string>();
  const lossNeighborIds = new Set<string>();
  const connectedNodeIds = new Set<string>([focusId]);
  const connectedEdgeIndices = new Set<number>();

  for (const edge of edges) {
    if (edge.winnerId === focusId) {
      winNeighborIds.add(edge.loserId);
      connectedNodeIds.add(edge.loserId);
      connectedEdgeIndices.add(edge.historyIndex);
    } else if (edge.loserId === focusId) {
      lossNeighborIds.add(edge.winnerId);
      connectedNodeIds.add(edge.winnerId);
      connectedEdgeIndices.add(edge.historyIndex);
    }
  }

  return {
    focusId,
    winNeighborIds,
    lossNeighborIds,
    connectedNodeIds,
    connectedEdgeIndices,
  };
}

/**
 * Computes a camera transform `{ tx, ty, zoom }` that frames `bounds` cleanly
 * inside `(viewportWidth x viewportHeight)` with breathing padding.
 */
export function computeFitCamera(
  bounds: ConstellationBounds,
  viewportWidth: number,
  viewportHeight: number,
  padding = 44
): CameraTransform {
  const safeW = Math.max(120, viewportWidth);
  const safeH = Math.max(120, viewportHeight);
  const availW = Math.max(60, safeW - padding * 2);
  const availH = Math.max(60, safeH - padding * 2);

  const rawZoom = Math.min(availW / Math.max(1, bounds.width), availH / Math.max(1, bounds.height));
  const zoom = roundCoord(Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, rawZoom)));

  return {
    tx: roundCoord(safeW / 2 - bounds.centerX * zoom),
    ty: roundCoord(safeH / 2 - bounds.centerY * zoom),
    zoom,
  };
}

export function clampCameraZoom(zoom: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
}

export function screenToWorld(
  screenX: number,
  screenY: number,
  camera: CameraTransform
): { x: number; y: number } {
  return {
    x: (screenX - camera.tx) / camera.zoom,
    y: (screenY - camera.ty) / camera.zoom,
  };
}

export function worldToScreen(
  worldX: number,
  worldY: number,
  camera: CameraTransform
): { x: number; y: number } {
  return {
    x: worldX * camera.zoom + camera.tx,
    y: worldY * camera.zoom + camera.ty,
  };
}

/**
 * Zooms smoothly around a focal screen coordinate (mouse cursor or pinch midpoint)
 * so the world point under the user's fingers/pointer stays anchored.
 */
export function zoomCameraAtPoint(
  camera: CameraTransform,
  nextZoomRaw: number,
  focalScreenX: number,
  focalScreenY: number
): CameraTransform {
  const nextZoom = clampCameraZoom(nextZoomRaw);
  const worldBefore = screenToWorld(focalScreenX, focalScreenY, camera);
  return {
    zoom: nextZoom,
    tx: focalScreenX - worldBefore.x * nextZoom,
    ty: focalScreenY - worldBefore.y * nextZoom,
  };
}
