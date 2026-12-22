export interface EndlessCollectionCandidate {
  readonly id: string;
  readonly completedPairs: number;
  readonly totalPairs: number;
  readonly score?: number | null;
}

/**
 * Selects the next collection to pull a matchup from in Endless Mode.
 *
 * Priority rules:
 * 1. Only collections with remaining pairs (`completedPairs < totalPairs`) are eligible.
 * 2. Collections with less activity (fewest `completedPairs`) have highest priority.
 * 3. Ties break by lowest completion ratio (`completedPairs / totalPairs`),
 *    then higher MAL rating tier (`score` descending), then stable `id`.
 */
export function pickNextEndlessCollection(
  candidates: readonly EndlessCollectionCandidate[],
  lockedCollectionId?: string | null
): EndlessCollectionCandidate | null {
  if (lockedCollectionId) {
    const locked = candidates.find(
      (c) => c.id === lockedCollectionId && c.completedPairs < c.totalPairs
    );
    return locked ?? null;
  }

  const eligible = candidates.filter((c) => c.completedPairs < c.totalPairs);
  if (eligible.length === 0) {
    return null;
  }

  const sorted = [...eligible].sort((a, b) => {
    const activityDiff = a.completedPairs - b.completedPairs;
    if (activityDiff !== 0) {
      return activityDiff;
    }

    const ratioA = a.totalPairs > 0 ? a.completedPairs / a.totalPairs : 1;
    const ratioB = b.totalPairs > 0 ? b.completedPairs / b.totalPairs : 1;
    if (Math.abs(ratioA - ratioB) > 1e-9) {
      return ratioA - ratioB;
    }

    const scoreA = a.score ?? 0;
    const scoreB = b.score ?? 0;
    if (scoreA !== scoreB) {
      return scoreB - scoreA;
    }

    return a.id.localeCompare(b.id);
  });

  return sorted[0] ?? null;
}
