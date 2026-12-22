/**
 * Computes the continuous 3-decimal tier score for an entry within a rated collection.
 *
 * - For tiers 1..9: #1 maps to `S.999` and #N (last place) maps to `S.000`,
 *   linearly interpolated by rank position.
 * - For tier 10: #1 maps to `100.000` and #N (last place) maps to `10.000`,
 *   linearly interpolated across the 10..100 masterpiece scale.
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

  const maxSpan = tierRating === 10 ? 90 : 0.999;

  if (totalItems === 1) {
    return Number((tierRating + maxSpan).toFixed(3));
  }

  const ratio = (totalItems - rankPosition) / (totalItems - 1);
  return Number((tierRating + maxSpan * ratio).toFixed(3));
}

export function formatTierDecimalScore(score: number): string {
  return score.toFixed(3);
}
