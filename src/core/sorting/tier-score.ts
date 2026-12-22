/**
 * Computes the continuous 3-decimal tier score for an entry within a rated collection.
 *
 * - For tiers 1..9: #1 maps to `S.999` and #N (last place) maps to `S.000`,
 *   linearly interpolated by rank position.
 * - For tier 10: uses the exact same `0.999`-wide band (`10.000` for last place up to
 *   `10.999` for #1 all-time) so every Rated 10 entry remains strictly above `9.999`
 *   and every tier shares uniform monotonic resolution.
 */
export function computeTierDecimalScore(
  tierRating: number,
  rankPosition: number,
  totalItems: number
): number {
  if (!Number.isInteger(tierRating) || tierRating < 1 || tierRating > 10) {
    throw new RangeError("tierRating must be an integer between 1 and 10");
  }
  if (!Number.isInteger(totalItems) || totalItems < 1) {
    throw new RangeError("totalItems must be a positive integer");
  }
  if (!Number.isInteger(rankPosition) || rankPosition < 1 || rankPosition > totalItems) {
    throw new RangeError("rankPosition must be an integer between 1 and totalItems");
  }

  if (totalItems === 1) {
    return Number((tierRating + 0.999).toFixed(3));
  }

  const ratio = (totalItems - rankPosition) / (totalItems - 1);
  return Number((tierRating + 0.999 * ratio).toFixed(3));
}

export function formatTierDecimalScore(score: number): string {
  return score.toFixed(3);
}
