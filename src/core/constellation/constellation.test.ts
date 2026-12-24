import { describe, expect, it } from "vitest";
import type { ComparisonRecord } from "../sorting/types";
import {
  clampCameraZoom,
  computeBoundsForNodes,
  computeConstellationLayout,
  computeFitCamera,
  computeNeighborhood,
  computeVisibleLabelIds,
  createSpatialIndex,
  hitTestNode,
  queryViewportNodes,
  screenToWorld,
  worldToScreen,
  zoomCameraAtPoint,
} from "./index";

function makeRecord(winnerId: string, loserId: string, timestamp = 1000): ComparisonRecord {
  return {
    leftId: winnerId,
    rightId: loserId,
    winnerId,
    loserId,
    timestamp,
  };
}

describe("constellation layout engine", () => {
  it("handles empty collections cleanly with valid fallback bounds", () => {
    const layout = computeConstellationLayout([], []);
    expect(layout.nodes).toHaveLength(0);
    expect(layout.edges).toHaveLength(0);
    expect(layout.comparedCount).toBe(0);
    expect(layout.uncomparedCount).toBe(0);
    expect(layout.bounds.width).toBeGreaterThan(0);
    expect(layout.bounds.height).toBeGreaterThan(0);
  });

  it("places all uncompared items on an outer halo when no history exists", () => {
    const ids = Array.from({ length: 30 }, (_, i) => `anime-${i + 1}`);
    const layout = computeConstellationLayout(ids, []);
    expect(layout.comparedCount).toBe(0);
    expect(layout.uncomparedCount).toBe(30);
    expect(layout.nodes.every((n) => !n.compared && n.rankPosition === null)).toBe(true);

    // Every uncompared star sits at a non-zero radius around the origin
    for (const node of layout.nodes) {
      expect(Math.hypot(node.x, node.y)).toBeGreaterThan(100);
    }
  });

  it("produces deterministic coordinates and pulls defeated nodes closer to the winner they lost to", () => {
    const ids = ["champ", "rival", "a1", "a2", "a3", "b1", "b2", "b3", "uncompared-1"];
    const history: ComparisonRecord[] = [
      makeRecord("champ", "a1", 1),
      makeRecord("champ", "a2", 2),
      makeRecord("champ", "a3", 3),
      makeRecord("rival", "b1", 4),
      makeRecord("rival", "b2", 5),
      makeRecord("rival", "b3", 6),
      makeRecord("champ", "rival", 7),
    ];

    const first = computeConstellationLayout(ids, history);
    const second = computeConstellationLayout(ids, history);
    expect(first).toEqual(second);
    expect(first.comparedCount).toBe(8);
    expect(first.uncomparedCount).toBe(1);

    const byId = new Map(first.nodes.map((n) => [n.id, n]));
    const champ = byId.get("champ")!;
    const a1 = byId.get("a1")!;
    const uncompared = byId.get("uncompared-1")!;

    expect(champ.rankPosition).toBe(1);
    expect(champ.wins).toBe(4);
    expect(champ.losses).toBe(0);
    expect(uncompared.compared).toBe(false);

    // Defeated node a1 stays close to champ and well inside the uncompared halo
    const distChampToA1 = Math.hypot(champ.x - a1.x, champ.y - a1.y);
    const distUncompared = Math.hypot(uncompared.x, uncompared.y);
    expect(distChampToA1).toBeLessThan(distUncompared);
    expect(distUncompared).toBeGreaterThan(first.orbitRadius);
  });

  it("handles zero iterations and single-item collections cleanly without NaN coordinates", () => {
    const single = computeConstellationLayout(["only"], []);
    const only = single.nodes.find((n) => n.id === "only")!;
    expect(Number.isFinite(only.x)).toBe(true);
    expect(Number.isFinite(only.y)).toBe(true);
    expect(only.compared).toBe(false);

    const zeroIter = computeConstellationLayout(
      ["a", "b"],
      [makeRecord("a", "b", 1)],
      { iterations: 0 }
    );
    expect(zeroIter.comparedCount).toBe(2);
    expect(zeroIter.nodes.every((n) => Number.isFinite(n.x) && Number.isFinite(n.y))).toBe(true);
  });

  it("scales cleanly and quickly for large graphs (440 nodes, 2100+ edges)", () => {
    const ids = Array.from({ length: 440 }, (_, i) => `node-${i}`);
    const history: ComparisonRecord[] = [];
    for (let i = 0; i < 360; i += 1) {
      for (let k = 1; k <= 6; k += 1) {
        const loser = (i + k * 7) % 360;
        if (loser !== i) {
          history.push(makeRecord(`node-${i}`, `node-${loser}`, i * 10 + k));
        }
      }
    }

    const start = performance.now();
    const layout = computeConstellationLayout(ids, history);
    const elapsedMs = performance.now() - start;

    expect(layout.nodes).toHaveLength(440);
    expect(layout.comparedCount).toBe(360);
    expect(layout.uncomparedCount).toBe(80);
    expect(layout.edges).toHaveLength(history.length);
    expect(elapsedMs).toBeLessThan(900);

    // Verify no NaN coordinates across all 440 nodes
    for (const node of layout.nodes) {
      expect(Number.isFinite(node.x)).toBe(true);
      expect(Number.isFinite(node.y)).toBe(true);
    }

    // Also test medium batch (200 compared) branch
    const medIds = Array.from({ length: 200 }, (_, i) => `m-${i}`);
    const medHistory = Array.from({ length: 199 }, (_, i) => makeRecord(`m-${i}`, `m-${i + 1}`, i));
    const medLayout = computeConstellationLayout(medIds, medHistory);
    expect(medLayout.comparedCount).toBe(200);
  });

  it("computes direct 1-hop win/loss neighborhood accurately", () => {
    const layout = computeConstellationLayout(
      ["a", "b", "c", "d"],
      [makeRecord("a", "b", 1), makeRecord("c", "a", 2), makeRecord("b", "d", 3)]
    );

    const hood = computeNeighborhood("a", layout.edges);
    expect(hood.focusId).toBe("a");
    expect([...hood.winNeighborIds]).toEqual(["b"]);
    expect([...hood.lossNeighborIds]).toEqual(["c"]);
    expect(hood.connectedNodeIds.has("a")).toBe(true);
    expect(hood.connectedNodeIds.has("b")).toBe(true);
    expect(hood.connectedNodeIds.has("c")).toBe(true);
    expect(hood.connectedNodeIds.has("d")).toBe(false);
    expect(hood.connectedEdgeIndices.has(0)).toBe(true);
    expect(hood.connectedEdgeIndices.has(1)).toBe(true);
    expect(hood.connectedEdgeIndices.has(2)).toBe(false);
  });

  it("computes camera fit, coordinate round-trip, clamping, and focal-point zoom accurately", () => {
    const bounds = computeBoundsForNodes([
      { x: -100, y: -50, radius: 10 },
      { x: 100, y: 50, radius: 10 },
    ]);
    expect(bounds.centerX).toBe(0);
    expect(bounds.centerY).toBe(0);

    const cam = computeFitCamera(bounds, 800, 600, 40);
    const centerScreen = worldToScreen(0, 0, cam);
    expect(centerScreen.x).toBeCloseTo(400, 0);
    expect(centerScreen.y).toBeCloseTo(300, 0);

    const backToWorld = screenToWorld(centerScreen.x, centerScreen.y, cam);
    expect(backToWorld.x).toBeCloseTo(0, 3);
    expect(backToWorld.y).toBeCloseTo(0, 3);

    expect(clampCameraZoom(0.01)).toBe(0.2);
    expect(clampCameraZoom(99)).toBe(4.5);

    // Focal-point zoom preserves the world coordinate underneath the cursor
    const focalScreenX = 260;
    const focalScreenY = 180;
    const worldBefore = screenToWorld(focalScreenX, focalScreenY, cam);
    const zoomed = zoomCameraAtPoint(cam, cam.zoom * 1.5, focalScreenX, focalScreenY);
    const worldAfter = screenToWorld(focalScreenX, focalScreenY, zoomed);
    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 4);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 4);
  });
});

describe("constellation spatial index & LOD label culling", () => {
  it("hit-tests nodes accurately with touch-friendly minimum radius and spatial viewport queries", () => {
    const layout = computeConstellationLayout(
      ["alpha", "beta", "gamma", "delta"],
      [makeRecord("alpha", "beta", 1), makeRecord("beta", "gamma", 2)]
    );
    const index = createSpatialIndex(layout.nodes, 64);

    const alpha = layout.nodes.find((n) => n.id === "alpha")!;
    const hitDirect = hitTestNode(index, alpha.x, alpha.y, 1);
    expect(hitDirect?.id).toBe("alpha");

    // Slightly offset tap still hits due to touch-friendly minimum radius
    const hitOffset = hitTestNode(index, alpha.x + 8, alpha.y - 6, 1, 22);
    expect(hitOffset?.id).toBe("alpha");

    // Far away tap misses
    expect(hitTestNode(index, 99999, 99999, 1)).toBeNull();

    // Narrow viewport query returns matching subset
    const local = queryViewportNodes(index, alpha.x - 10, alpha.y - 10, alpha.x + 10, alpha.y + 10, 20);
    expect(local.some((n) => n.id === "alpha")).toBe(true);

    // Very wide viewport query hits the linear-scan branch and returns all nodes
    const all = queryViewportNodes(index, -50_000, -50_000, 50_000, 50_000, 0);
    expect(all).toHaveLength(layout.nodes.length);
  });

  it("culls overlapping labels while prioritizing hovered, selected, and connected stars", () => {
    const layout = computeConstellationLayout(
      ["a", "b", "c", "d", "e", "unplayed"],
      [
        makeRecord("a", "b", 1),
        makeRecord("a", "c", 2),
        makeRecord("b", "d", 3),
        makeRecord("c", "e", 4),
      ]
    );
    const camera = computeFitCamera(layout.bounds, 360, 420, 32);

    // Priority labels (hovered/selected) always survive even when overlapping
    const labels = computeVisibleLabelIds(layout.nodes, {
      camera,
      viewportWidth: 360,
      viewportHeight: 420,
      selectedId: "a",
      hoveredId: "b",
      connectedIds: new Set(["a", "b", "c"]),
      estimateWidth: () => 110,
    });

    expect(labels.has("a")).toBe(true);
    expect(labels.has("b")).toBe(true);
    expect(labels.has("d")).toBe(false);
    expect(labels.has("unplayed")).toBe(false);

    // Zoomed-in view without focus allows more labels and includes uncompared when zoomed >= 1.35
    const zoomedLabels = computeVisibleLabelIds(layout.nodes, {
      camera: { ...camera, zoom: 1.8 },
      viewportWidth: 1280,
      viewportHeight: 800,
      selectedId: null,
      hoveredId: null,
      connectedIds: null,
      maxLabels: 20,
    });
    expect(zoomedLabels.size).toBeGreaterThan(0);

    // Exercise same-cell spatial bucketing, off-screen label culling, overlap culling & maxLabels cap
    const clusteredNodes = [
      { id: "c1", x: 0, y: 0, radius: 10, rankPosition: 1, rankScore: 95, wins: 5, losses: 0, comparisonCount: 5, winRate: 1, compared: true },
      { id: "c2", x: 5, y: 5, radius: 9, rankPosition: 2, rankScore: 80, wins: 4, losses: 1, comparisonCount: 5, winRate: 0.8, compared: true },
      { id: "c3", x: 180, y: 0, radius: 8, rankPosition: 3, rankScore: 70, wins: 3, losses: 2, comparisonCount: 5, winRate: 0.6, compared: true },
      { id: "c4", x: 360, y: 0, radius: 8, rankPosition: 4, rankScore: 60, wins: 2, losses: 3, comparisonCount: 5, winRate: 0.4, compared: true },
      { id: "offscreen", x: 9000, y: 9000, radius: 8, rankPosition: 5, rankScore: 50, wins: 1, losses: 4, comparisonCount: 5, winRate: 0.2, compared: true },
    ];
    const denseIndex = createSpatialIndex(clusteredNodes, 64);
    expect(hitTestNode(denseIndex, 1, 1, 1)?.id).toBe("c1");

    const midZoomLabels = computeVisibleLabelIds(clusteredNodes, {
      camera: { tx: 200, ty: 200, zoom: 1.2 },
      viewportWidth: 800,
      viewportHeight: 600,
      selectedId: null,
      hoveredId: null,
      connectedIds: null,
      maxLabels: 2,
    });
    expect(midZoomLabels.has("c1")).toBe(true);
    expect(midZoomLabels.has("c2")).toBe(false); // overlaps c1
    expect(midZoomLabels.has("offscreen")).toBe(false);
    expect(midZoomLabels.size).toBeLessThanOrEqual(2);
  });
});
