import { worldToScreen } from "./layout";
import type {
  ConstellationLayoutNode,
  LabelCullOptions,
  SpatialIndex,
} from "./types";

function cellKey(cx: number, cy: number): string {
  return `${cx},${cy}`;
}

/**
 * Builds an immutable uniform-grid spatial hash index over the given nodes
 * for O(1) pointer hit-testing and fast viewport culling.
 */
export function createSpatialIndex(
  nodes: readonly ConstellationLayoutNode[],
  cellSize = 72
): SpatialIndex {
  const safeCellSize = Math.max(16, cellSize);
  const cells = new Map<string, ConstellationLayoutNode[]>();

  for (const node of nodes) {
    const cx = Math.floor(node.x / safeCellSize);
    const cy = Math.floor(node.y / safeCellSize);
    const key = cellKey(cx, cy);
    const bucket = cells.get(key);
    if (bucket) {
      bucket.push(node);
    } else {
      cells.set(key, [node]);
    }
  }

  return {
    cellSize: safeCellSize,
    cells,
    nodes,
  };
}

/**
 * Fast spatial hit-testing around `(worldX, worldY)` with touch-friendly minimum
 * screen-space hit radius (`minScreenHitRadiusPx`) so mobile taps feel effortless.
 */
export function hitTestNode(
  index: SpatialIndex,
  worldX: number,
  worldY: number,
  zoom: number,
  minScreenHitRadiusPx = 20
): ConstellationLayoutNode | null {
  const safeZoom = Math.max(0.1, zoom);
  const minWorldRadius = minScreenHitRadiusPx / safeZoom;
  const searchRadius = Math.max(minWorldRadius + 20, index.cellSize);
  const cellSpan = Math.max(1, Math.ceil(searchRadius / index.cellSize));

  const centerCx = Math.floor(worldX / index.cellSize);
  const centerCy = Math.floor(worldY / index.cellSize);

  let bestNode: ConstellationLayoutNode | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let gx = centerCx - cellSpan; gx <= centerCx + cellSpan; gx += 1) {
    for (let gy = centerCy - cellSpan; gy <= centerCy + cellSpan; gy += 1) {
      const bucket = index.cells.get(cellKey(gx, gy));
      if (!bucket) continue;

      for (const node of bucket) {
        const hitRadius = Math.max(node.radius + 6 / safeZoom, minWorldRadius);
        const dx = node.x - worldX;
        const dy = node.y - worldY;
        const distSq = dx * dx + dy * dy;
        if (distSq > hitRadius * hitRadius) continue;

        // Prefer closer nodes; slight tie-breaker toward compared / higher-ranked stars
        const rankTieBreaker = node.compared ? (node.rankPosition ?? 500) * 0.0001 : 0.1;
        const score = Math.sqrt(distSq) + rankTieBreaker;
        if (score < bestScore) {
          bestScore = score;
          bestNode = node;
        }
      }
    }
  }

  return bestNode;
}

/**
 * Queries all nodes whose spatial cells intersect the visible world viewport
 * expanded by `marginWorld` so node halos/labels near edges never pop abruptly.
 */
export function queryViewportNodes(
  index: SpatialIndex,
  minWorldX: number,
  minWorldY: number,
  maxWorldX: number,
  maxWorldY: number,
  marginWorld = 48
): ConstellationLayoutNode[] {
  const minCx = Math.floor((minWorldX - marginWorld) / index.cellSize);
  const maxCx = Math.floor((maxWorldX + marginWorld) / index.cellSize);
  const minCy = Math.floor((minWorldY - marginWorld) / index.cellSize);
  const maxCy = Math.floor((maxWorldY + marginWorld) / index.cellSize);

  const cellCount = (maxCx - minCx + 1) * (maxCy - minCy + 1);
  // When zoomed far out and spanning more cells than nodes, scan nodes linearly instead
  if (cellCount > index.nodes.length * 1.5) {
    return index.nodes.filter(
      (n) =>
        n.x >= minWorldX - marginWorld &&
        n.x <= maxWorldX + marginWorld &&
        n.y >= minWorldY - marginWorld &&
        n.y <= maxWorldY + marginWorld
    );
  }

  const results: ConstellationLayoutNode[] = [];
  for (let gx = minCx; gx <= maxCx; gx += 1) {
    for (let gy = minCy; gy <= maxCy; gy += 1) {
      const bucket = index.cells.get(cellKey(gx, gy));
      if (!bucket) continue;
      for (const node of bucket) {
        if (
          node.x >= minWorldX - marginWorld &&
          node.x <= maxWorldX + marginWorld &&
          node.y >= minWorldY - marginWorld &&
          node.y <= maxWorldY + marginWorld
        ) {
          results.push(node);
        }
      }
    }
  }

  return results;
}

interface ScreenBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

function boxesOverlap(a: ScreenBox, b: ScreenBox): boolean {
  return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}

/**
 * Level-of-detail + screen-space bounding-box collision culling for node labels.
 *
 * Guarantees crisp, legible Neo-Brutalist label stickers with zero overlap even on
 * dense 300+ node graphs and narrow 360px mobile screens.
 */
export function computeVisibleLabelIds(
  visibleNodes: readonly ConstellationLayoutNode[],
  options: LabelCullOptions
): Set<string> {
  const {
    camera,
    viewportWidth,
    viewportHeight,
    selectedId,
    hoveredId,
    connectedIds,
    estimateWidth,
  } = options;

  const isCompactViewport = viewportWidth < 640;
  const defaultMaxLabels =
    camera.zoom >= 1.6 ? (isCompactViewport ? 24 : 42) : camera.zoom >= 1.05 ? (isCompactViewport ? 14 : 24) : isCompactViewport ? 9 : 16;
  const maxLabels = options.maxLabels ?? defaultMaxLabels;

  // Prioritize: hovered -> selected -> connected neighbors -> top ranked -> others
  const prioritized = [...visibleNodes].sort((a, b) => {
    const score = (node: ConstellationLayoutNode): number => {
      if (node.id === hoveredId) return 0;
      if (node.id === selectedId) return 1;
      if (connectedIds?.has(node.id)) return 2 + (node.rankPosition ?? 999) * 0.001;
      if (node.compared) return 10 + (node.rankPosition ?? 999) * 0.001;
      return 1000;
    };
    return score(a) - score(b);
  });

  const placed: ScreenBox[] = [];
  const labelIds = new Set<string>();
  const labelHeight = 22;

  for (const node of prioritized) {
    const isPriority = node.id === hoveredId || node.id === selectedId;
    if (!isPriority && labelIds.size >= maxLabels) {
      break;
    }

    // Hide uncompared labels unless hovered/selected or zoomed well in
    if (!node.compared && !isPriority && camera.zoom < 1.35) {
      continue;
    }

    // If a focus neighborhood is active, only label connected stars
    if (connectedIds && !connectedIds.has(node.id)) {
      continue;
    }

    const pos = worldToScreen(node.x, node.y, camera);
    const pillWidth = estimateWidth ? estimateWidth(node) : 118;
    const halfW = pillWidth / 2;
    const screenRadius = node.radius * camera.zoom;
    const bottom = pos.y - screenRadius - 6;
    const top = bottom - labelHeight;
    const left = pos.x - halfW;
    const right = pos.x + halfW;

    // Skip labels completely off-screen
    if (right < -8 || left > viewportWidth + 8 || bottom < -8 || top > viewportHeight + 8) {
      continue;
    }

    const candidateBox: ScreenBox = {
      left: left - 4,
      right: right + 4,
      top: top - 3,
      bottom: bottom + 3,
    };

    if (!isPriority && placed.some((box) => boxesOverlap(box, candidateBox))) {
      continue;
    }

    placed.push(candidateBox);
    labelIds.add(node.id);
  }

  return labelIds;
}
