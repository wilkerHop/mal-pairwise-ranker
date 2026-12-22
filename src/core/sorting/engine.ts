import { createSeededRng, shuffleWithRng } from "./prng";
import { computeItemSimilarity } from "./similarity";
import type {
  ComparisonRecord,
  PairMatchup,
  SortingItemMetadata,
  SortingProgress,
  SortingSessionState,
} from "./types";

export const DEFAULT_SORTING_SEED = 20260101;

export function countTotalPairs(itemCount: number): number {
  if (!Number.isInteger(itemCount) || itemCount < 0) {
    throw new RangeError("itemCount must be a non-negative integer");
  }
  if (itemCount < 2) {
    return 0;
  }
  return (itemCount * (itemCount - 1)) / 2;
}

export function makePairKey(idA: string, idB: string): string {
  return idA < idB ? `${idA}\u0000${idB}` : `${idB}\u0000${idA}`;
}

interface ScoredPair {
  pair: PairMatchup;
  score: number;
}

function generateShuffledPairs(
  uniqueIds: readonly string[],
  seed: number,
  excludeKeys?: ReadonlySet<string>,
  metadataById?: Readonly<Record<string, SortingItemMetadata>>
): PairMatchup[] {
  const rng = createSeededRng(seed);

  if (!metadataById) {
    const pairs: PairMatchup[] = [];
    for (let i = 0; i < uniqueIds.length; i += 1) {
      const idA = uniqueIds[i]!;
      for (let j = i + 1; j < uniqueIds.length; j += 1) {
        const idB = uniqueIds[j]!;
        if (excludeKeys?.has(makePairKey(idA, idB))) {
          continue;
        }
        const flip = rng() >= 0.5;
        pairs.push(flip ? { leftId: idB, rightId: idA } : { leftId: idA, rightId: idB });
      }
    }
    return shuffleWithRng(pairs, rng);
  }

  // Build all candidate pairs with similarity score + tiny deterministic jitter for ties
  const scored: ScoredPair[] = [];
  for (let i = 0; i < uniqueIds.length; i += 1) {
    const idA = uniqueIds[i]!;
    const metaA = metadataById[idA];
    for (let j = i + 1; j < uniqueIds.length; j += 1) {
      const idB = uniqueIds[j]!;
      if (excludeKeys?.has(makePairKey(idA, idB))) {
        continue;
      }
      const flip = rng() >= 0.5;
      const jitter = rng() * 0.001;
      const similarity = computeItemSimilarity(metaA, metadataById[idB]);
      scored.push({
        pair: flip ? { leftId: idB, rightId: idA } : { leftId: idA, rightId: idB },
        score: similarity + jitter,
      });
    }
  }

  // Sort once descending by similarity
  scored.sort((a, b) => b.score - a.score);

  // Schedule in coverage-first waves so unseen entries appear immediately while
  // matching the most similar pairs first within every wave.
  const shownCount = new Map<string, number>();
  for (const id of uniqueIds) {
    shownCount.set(id, 0);
  }

  const ordered: PairMatchup[] = [];
  let remaining = scored;
  let wave = 0;

  while (remaining.length > 0) {
    const afterStrict: ScoredPair[] = [];

    // Pass 1: match two entries that have both been shown at most `wave` times
    for (const item of remaining) {
      const cA = shownCount.get(item.pair.leftId) ?? 0;
      const cB = shownCount.get(item.pair.rightId) ?? 0;
      if (cA <= wave && cB <= wave) {
        ordered.push(item.pair);
        shownCount.set(item.pair.leftId, cA + 1);
        shownCount.set(item.pair.rightId, cB + 1);
      } else {
        afterStrict.push(item);
      }
    }

    // Pass 2: ensure any straggler still at <= `wave` (e.g. odd item count) gets its
    // highest-similarity partner before advancing to the next wave
    const nextRemaining: ScoredPair[] = [];
    for (const item of afterStrict) {
      const cA = shownCount.get(item.pair.leftId) ?? 0;
      const cB = shownCount.get(item.pair.rightId) ?? 0;
      if (cA <= wave || cB <= wave) {
        ordered.push(item.pair);
        shownCount.set(item.pair.leftId, cA + 1);
        shownCount.set(item.pair.rightId, cB + 1);
      } else {
        nextRemaining.push(item);
      }
    }

    remaining = nextRemaining;
    wave += 1;
  }

  return ordered;
}

export function createSortingSession(
  itemIds: readonly string[],
  seed: number = DEFAULT_SORTING_SEED,
  metadataById?: Readonly<Record<string, SortingItemMetadata>>
): SortingSessionState {
  const uniqueIds = Array.from(new Set(itemIds));
  const pairs = generateShuffledPairs(uniqueIds, seed, undefined, metadataById);

  return {
    version: 1,
    seed,
    itemIds: uniqueIds,
    pairs,
    currentIndex: 0,
    history: [],
  };
}

export function isSessionComplete(state: SortingSessionState): boolean {
  return state.currentIndex >= state.pairs.length;
}

export function getCurrentPair(state: SortingSessionState): PairMatchup | null {
  if (isSessionComplete(state)) {
    return null;
  }
  return state.pairs[state.currentIndex] ?? null;
}

export function getProgress(state: SortingSessionState): SortingProgress {
  const total = state.pairs.length;
  const completed = Math.min(state.currentIndex, total);
  const remaining = Math.max(0, total - completed);
  const percent = total === 0 ? 100 : Math.round((completed / total) * 100);

  return {
    completed,
    total,
    remaining,
    percent,
    isCompleted: remaining === 0,
  };
}

export function recordChoice(
  state: SortingSessionState,
  winnerId: string,
  timestamp: number = Date.now()
): SortingSessionState {
  const currentPair = getCurrentPair(state);
  if (!currentPair) {
    throw new Error("Cannot record choice: sorting session is already complete");
  }

  if (winnerId !== currentPair.leftId && winnerId !== currentPair.rightId) {
    throw new Error(
      `Invalid winnerId "${winnerId}": expected "${currentPair.leftId}" or "${currentPair.rightId}"`
    );
  }

  const loserId = winnerId === currentPair.leftId ? currentPair.rightId : currentPair.leftId;
  const record: ComparisonRecord = {
    leftId: currentPair.leftId,
    rightId: currentPair.rightId,
    winnerId,
    loserId,
    timestamp,
  };

  return {
    ...state,
    currentIndex: state.currentIndex + 1,
    history: [...state.history, record],
  };
}

export function undoLastChoice(state: SortingSessionState): SortingSessionState {
  if (state.history.length === 0 || state.currentIndex === 0) {
    return state;
  }

  return {
    ...state,
    currentIndex: state.currentIndex - 1,
    history: state.history.slice(0, -1),
  };
}

export function skipCurrentPair(state: SortingSessionState): SortingSessionState {
  if (isSessionComplete(state) || state.currentIndex >= state.pairs.length - 1) {
    return state;
  }

  const currentPair = state.pairs[state.currentIndex]!;
  const nextPairs: PairMatchup[] = [
    ...state.pairs.slice(0, state.currentIndex),
    ...state.pairs.slice(state.currentIndex + 1),
    currentPair,
  ];

  return {
    ...state,
    pairs: nextPairs,
  };
}

export function editComparison(
  state: SortingSessionState,
  historyIndex: number,
  newWinnerId: string,
  timestamp: number = Date.now()
): SortingSessionState {
  if (!Number.isInteger(historyIndex) || historyIndex < 0 || historyIndex >= state.history.length) {
    throw new RangeError(`Invalid historyIndex ${historyIndex}`);
  }

  const existing = state.history[historyIndex]!;
  if (newWinnerId !== existing.leftId && newWinnerId !== existing.rightId) {
    throw new Error(
      `Invalid winnerId "${newWinnerId}": expected "${existing.leftId}" or "${existing.rightId}"`
    );
  }

  if (existing.winnerId === newWinnerId) {
    return state;
  }

  const nextLoserId = newWinnerId === existing.leftId ? existing.rightId : existing.leftId;
  const updatedRecord: ComparisonRecord = {
    ...existing,
    winnerId: newWinnerId,
    loserId: nextLoserId,
    timestamp,
  };

  const nextHistory = state.history.slice();
  nextHistory[historyIndex] = updatedRecord;

  return {
    ...state,
    history: nextHistory,
  };
}

export function resetSession(
  state: SortingSessionState,
  newSeed: number = state.seed + 1,
  metadataById?: Readonly<Record<string, SortingItemMetadata>>
): SortingSessionState {
  return createSortingSession(state.itemIds, newSeed, metadataById);
}

export function reconcileSessionItems(
  state: SortingSessionState,
  nextItemIds: readonly string[],
  seed: number = state.seed + 1,
  metadataById?: Readonly<Record<string, SortingItemMetadata>>
): SortingSessionState {
  const uniqueNextIds = Array.from(new Set(nextItemIds));
  const nextIdSet = new Set(uniqueNextIds);

  // Preserve completed comparisons between surviving items
  const preservedHistory: ComparisonRecord[] = [];
  const completedKeys = new Set<string>();

  for (const record of state.history) {
    if (!nextIdSet.has(record.leftId) || !nextIdSet.has(record.rightId)) {
      continue;
    }
    const key = makePairKey(record.leftId, record.rightId);
    if (completedKeys.has(key)) {
      continue;
    }
    completedKeys.add(key);
    preservedHistory.push(record);
  }

  const completedPairs: PairMatchup[] = preservedHistory.map((record) => ({
    leftId: record.leftId,
    rightId: record.rightId,
  }));

  // Preserve remaining unplayed pairs between surviving items in their existing order
  const preservedRemaining: PairMatchup[] = [];
  const seenKeys = new Set<string>(completedKeys);

  for (const pair of state.pairs.slice(state.currentIndex)) {
    if (!nextIdSet.has(pair.leftId) || !nextIdSet.has(pair.rightId)) {
      continue;
    }
    const key = makePairKey(pair.leftId, pair.rightId);
    if (seenKeys.has(key)) {
      continue;
    }
    seenKeys.add(key);
    preservedRemaining.push(pair);
  }

  // Generate newly required pairs involving any added items
  const newPairs = generateShuffledPairs(uniqueNextIds, seed, seenKeys, metadataById);

  return {
    version: 1,
    seed: state.seed,
    itemIds: uniqueNextIds,
    pairs: [...completedPairs, ...preservedRemaining, ...newPairs],
    currentIndex: preservedHistory.length,
    history: preservedHistory,
  };
}
