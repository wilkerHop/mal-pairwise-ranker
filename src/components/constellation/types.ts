import type { ConstellationLayoutNode } from "@/core/constellation";
import type { AnimeCardDTO } from "@/server/collections/service";

export type ConstellationViewMode = "full" | "focus";

export interface ConstellationCollectionOption {
  readonly id: string;
  readonly name: string;
  readonly itemCount: number;
  readonly completedPairs: number;
  readonly totalPairs: number;
  readonly isBasicRating: boolean;
}

export interface ConstellationNodeRecord {
  readonly layout: ConstellationLayoutNode;
  readonly anime: AnimeCardDTO;
}

export interface OpponentMatchup {
  readonly historyIndex: number;
  readonly opponentId: string;
  readonly timestamp: number;
}

export interface ConstellationCanvasHandle {
  fitAll: () => void;
  fitNodes: (nodeIds: ReadonlySet<string>) => void;
  focusNode: (nodeId: string, minZoom?: number) => void;
  zoomBy: (factor: number) => void;
  resetView: () => void;
}
