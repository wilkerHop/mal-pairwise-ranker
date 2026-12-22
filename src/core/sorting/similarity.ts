import type { SortingItemMetadata } from "./types";

function jaccardSimilarity(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined
): number {
  if (!a || !b || a.length === 0 || b.length === 0) {
    return 0;
  }
  const setA = new Set(a.map((v) => v.trim().toLowerCase()).filter((v) => v.length > 0));
  const setB = new Set(b.map((v) => v.trim().toLowerCase()).filter((v) => v.length > 0));
  if (setA.size === 0 || setB.size === 0) {
    return 0;
  }

  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) {
      intersection += 1;
    }
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function sameNormalizedString(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) {
    return false;
  }
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  return normA.length > 0 && normA === normB;
}

/**
 * Computes a deterministic similarity score between two anime entries across all
 * MAL attributes (genres/themes, studios, media type, adapted source, release year,
 * season, MAL community mean score, and age rating).
 */
export function computeItemSimilarity(
  a: SortingItemMetadata | undefined,
  b: SortingItemMetadata | undefined
): number {
  if (!a || !b) {
    return 0;
  }

  let score = 0;

  // Genres & themes overlap (MAL API v2 includes genres, themes, and demographics)
  score += 3.0 * jaccardSimilarity(a.genres, b.genres);

  // Shared studios
  score += 2.5 * jaccardSimilarity(a.studios, b.studios);

  // Same media format (TV vs TV, Movie vs Movie, OVA vs OVA, etc.)
  if (sameNormalizedString(a.mediaType, b.mediaType)) {
    score += 1.5;
  }

  // Same adaptation source (Manga, Light Novel, Original, Visual Novel, etc.)
  if (sameNormalizedString(a.source, b.source)) {
    score += 1.2;
  }

  // Release year proximity (closer years receive higher weight)
  if (a.seasonYear != null && b.seasonYear != null) {
    score += 1.5 / (1 + Math.abs(a.seasonYear - b.seasonYear) / 3);
  }

  // Same release season
  if (sameNormalizedString(a.season, b.season)) {
    score += 0.3;
  }

  // MAL community mean score proximity
  if (a.meanScore != null && b.meanScore != null) {
    score += 1.0 / (1 + Math.abs(a.meanScore - b.meanScore) / 0.4);
  }

  // Same age rating (e.g. PG-13, R)
  if (sameNormalizedString(a.rating, b.rating)) {
    score += 0.5;
  }

  return score;
}
