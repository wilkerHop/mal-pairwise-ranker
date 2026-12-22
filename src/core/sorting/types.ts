export interface PairMatchup {
  readonly leftId: string;
  readonly rightId: string;
}

export interface ComparisonRecord {
  readonly leftId: string;
  readonly rightId: string;
  readonly winnerId: string;
  readonly loserId: string;
  readonly timestamp: number;
}

export interface SortingItemMetadata {
  readonly studios?: readonly string[];
  readonly genres?: readonly string[];
  readonly season?: string | null;
  readonly seasonYear?: number | null;
  readonly mediaType?: string | null;
  readonly source?: string | null;
  readonly rating?: string | null;
  readonly meanScore?: number | null;
}

export interface SortingSessionState {
  readonly version: 1;
  readonly seed: number;
  readonly itemIds: readonly string[];
  readonly pairs: readonly PairMatchup[];
  readonly currentIndex: number;
  readonly history: readonly ComparisonRecord[];
}

export type CompactHistoryTuple = readonly [
  leftIdx: number,
  rightIdx: number,
  winnerSide: 0 | 1,
  timestamp: number,
];

export interface CompactSortingSessionState {
  readonly version: 2;
  readonly seed: number;
  readonly itemIds: readonly string[];
  readonly currentIndex: number;
  readonly history: readonly CompactHistoryTuple[];
  readonly customPairs?: readonly number[];
}

export interface SortingProgress {
  readonly completed: number;
  readonly total: number;
  readonly remaining: number;
  readonly percent: number;
  readonly isCompleted: boolean;
}

export interface RankedItem {
  readonly itemId: string;
  readonly rankPosition: number;
  readonly rankScore: number;
  readonly wins: number;
  readonly losses: number;
  readonly comparisonCount: number;
  readonly winRate: number;
  readonly sonnebornBerger: number;
}
