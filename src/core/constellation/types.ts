export interface ConstellationLayoutNode {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly rankPosition: number | null;
  readonly rankScore: number;
  readonly wins: number;
  readonly losses: number;
  readonly comparisonCount: number;
  readonly winRate: number;
  readonly compared: boolean;
}

export interface ConstellationLayoutEdge {
  readonly key: string;
  readonly historyIndex: number;
  readonly winnerId: string;
  readonly loserId: string;
  readonly timestamp: number;
}

export interface ConstellationBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly width: number;
  readonly height: number;
  readonly centerX: number;
  readonly centerY: number;
}

export interface ConstellationLayoutOptions {
  /** Number of neighbor-attraction layout iterations (default 45). */
  readonly iterations?: number;
  /** Target spacing between a loser and its winner in world pixels (default 76). */
  readonly neighborTargetDistance?: number;
  /** Spatial grid cell size for repulsion & hit testing (default 140). */
  readonly repulsionRadius?: number;
}

export interface ConstellationGraphLayout {
  readonly nodes: readonly ConstellationLayoutNode[];
  readonly edges: readonly ConstellationLayoutEdge[];
  readonly bounds: ConstellationBounds;
  readonly orbitRadius: number;
  readonly comparedCount: number;
  readonly uncomparedCount: number;
}

export interface ConstellationNeighborhood {
  readonly focusId: string;
  readonly winNeighborIds: ReadonlySet<string>;
  readonly lossNeighborIds: ReadonlySet<string>;
  readonly connectedNodeIds: ReadonlySet<string>;
  readonly connectedEdgeIndices: ReadonlySet<number>;
}

export interface CameraTransform {
  readonly tx: number;
  readonly ty: number;
  readonly zoom: number;
}

export interface SpatialIndex {
  readonly cellSize: number;
  readonly cells: ReadonlyMap<string, readonly ConstellationLayoutNode[]>;
  readonly nodes: readonly ConstellationLayoutNode[];
}

export interface LabelCullOptions {
  readonly camera: CameraTransform;
  readonly viewportWidth: number;
  readonly viewportHeight: number;
  readonly selectedId: string | null;
  readonly hoveredId: string | null;
  readonly connectedIds: ReadonlySet<string> | null;
  readonly maxLabels?: number;
  readonly estimateWidth?: (node: ConstellationLayoutNode) => number;
}
