export interface RelatedAnimeRef {
  readonly malAnimeId: number;
  readonly title: string;
  readonly relationType: string;
}

export interface RelationTargetMetadata {
  readonly titleEn: string;
  readonly titleMain: string;
  readonly mediaType: string | null;
}

export interface RelationGraphEntry extends RelationTargetMetadata {
  readonly malAnimeId: number;
  readonly relatedAnime: readonly RelatedAnimeRef[];
}

const MAX_RELATED_TITLE_LENGTH = 36;
export const MAX_RELATION_CHAIN_DEPTH = 20;

const PROMOTIONAL_MEDIA_TYPES = new Set(["music", "pv", "cm"]);
const MAIN_SERIES_MEDIA_TYPES = new Set(["tv", "movie"]);

export function formatOrdinal(n: number): string {
  const abs = Math.abs(Math.trunc(n));
  const mod100 = abs % 100;
  if (mod100 >= 11 && mod100 <= 13) {
    return `${abs}th`;
  }
  switch (abs % 10) {
    case 1:
      return `${abs}st`;
    case 2:
      return `${abs}nd`;
    case 3:
      return `${abs}rd`;
    default:
      return `${abs}th`;
  }
}

function truncateTitle(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length <= MAX_RELATED_TITLE_LENGTH) {
    return trimmed;
  }
  return `${trimmed.slice(0, MAX_RELATED_TITLE_LENGTH - 1).trimEnd()}…`;
}

function normalizeMediaType(raw: string | null | undefined): string {
  return (raw ?? "").trim().toLowerCase();
}

function normalizeRelationType(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

function lookupTargetMetadata(
  malAnimeId: number,
  entriesByMalId: ReadonlyMap<number, RelationGraphEntry>,
  knownMetaByMalId?: ReadonlyMap<number, RelationTargetMetadata>
): RelationTargetMetadata | undefined {
  return knownMetaByMalId?.get(malAnimeId) ?? entriesByMalId.get(malAnimeId);
}

function resolveDisplayTitle(
  ref: RelatedAnimeRef,
  entriesByMalId: ReadonlyMap<number, RelationGraphEntry>,
  knownMetaByMalId?: ReadonlyMap<number, RelationTargetMetadata>
): string {
  const known = lookupTargetMetadata(ref.malAnimeId, entriesByMalId, knownMetaByMalId);
  const title = known ? known.titleEn || known.titleMain : ref.title;
  return truncateTitle(title);
}

function isPromotionalMediaType(mediaType: string): boolean {
  return PROMOTIONAL_MEDIA_TYPES.has(mediaType);
}

/**
 * Computes a concise, high-relevance human-readable relation description for an anime card
 * based on MAL's `related_anime` links (e.g., "3rd entry of X", "Sequel of X", "Prequel of X",
 * "Music from X", "Side story of X", "Spin-off from X", "Full story of X").
 *
 * - `entriesByMalId` contains entries whose `relatedAnime` graph is known (used for verified prequel chains).
 * - `knownMetaByMalId` optionally supplies title/mediaType metadata for the wider library so English titles
 *   and low-relevance promotional targets (music/PV/CM) are resolved accurately even when unfetched.
 */
export function computeRelationSummary(
  entry: RelationGraphEntry,
  entriesByMalId: ReadonlyMap<number, RelationGraphEntry>,
  knownMetaByMalId?: ReadonlyMap<number, RelationTargetMetadata>
): string | null {
  if (entry.relatedAnime.length === 0) {
    return null;
  }

  const byType = new Map<string, RelatedAnimeRef[]>();
  for (const rel of entry.relatedAnime) {
    const key = normalizeRelationType(rel.relationType);
    const list = byType.get(key);
    if (list) list.push(rel);
    else byType.set(key, [rel]);
  }

  const firstOf = (...types: string[]): RelatedAnimeRef | null => {
    for (const type of types) {
      const list = byType.get(type);
      if (list && list.length > 0) {
        return list[0]!;
      }
    }
    return null;
  };

  const firstNonPromotional = (candidates: readonly RelatedAnimeRef[]): RelatedAnimeRef | null => {
    for (const ref of candidates) {
      const targetMeta = lookupTargetMetadata(ref.malAnimeId, entriesByMalId, knownMetaByMalId);
      const targetType = normalizeMediaType(targetMeta?.mediaType);
      if (!targetType || !isPromotionalMediaType(targetType)) {
        return ref;
      }
    }
    return candidates[0] ?? null;
  };

  const mediaType = normalizeMediaType(entry.mediaType);

  // 1. Music / PV / CM entries tied to a franchise/anime
  if (isPromotionalMediaType(mediaType)) {
    const prioritized: RelatedAnimeRef[] = [];
    for (const type of ["parent_story", "other", "character", "side_story", "prequel", "sequel"]) {
      const list = byType.get(type);
      if (list) prioritized.push(...list);
    }
    const target = firstNonPromotional(prioritized) ?? entry.relatedAnime[0]!;
    const label = resolveDisplayTitle(target, entriesByMalId, knownMetaByMalId);
    if (mediaType === "music") {
      return `Music from ${label}`;
    }
    if (mediaType === "pv") {
      return `PV for ${label}`;
    }
    return `CM for ${label}`;
  }

  // 2. Sequel chain: only emit an exact ordinal ("2nd/3rd entry of X") when traversal
  // reaches a verified root entry in entriesByMalId with no prequel, cycle, or depth overflow.
  const directPrequel = firstOf("prequel");
  if (directPrequel) {
    const visited = new Set<number>([entry.malAnimeId]);
    let steps = 0;
    let currentRef: RelatedAnimeRef = directPrequel;
    let verifiedRoot = false;

    while (steps < MAX_RELATION_CHAIN_DEPTH) {
      if (visited.has(currentRef.malAnimeId)) {
        break;
      }
      visited.add(currentRef.malAnimeId);
      steps += 1;

      const prevNode = entriesByMalId.get(currentRef.malAnimeId);
      if (!prevNode) {
        break;
      }
      const nextPrequel = prevNode.relatedAnime.find(
        (r) => normalizeRelationType(r.relationType) === "prequel"
      );
      if (!nextPrequel) {
        verifiedRoot = true;
        break;
      }
      currentRef = nextPrequel;
    }

    if (verifiedRoot) {
      const rootTitle = resolveDisplayTitle(currentRef, entriesByMalId, knownMetaByMalId);
      return `${formatOrdinal(steps + 1)} entry of ${rootTitle}`;
    }

    return `Sequel of ${resolveDisplayTitle(directPrequel, entriesByMalId, knownMetaByMalId)}`;
  }

  // 3. Parent story -> this entry is a side story of the parent
  const parentStory = firstOf("parent_story");
  if (parentStory) {
    return `Side story of ${resolveDisplayTitle(parentStory, entriesByMalId, knownMetaByMalId)}`;
  }

  // 4. Full story -> this entry is a summary/recap of the full story
  const fullStory = firstOf("full_story");
  if (fullStory) {
    return `Summary of ${resolveDisplayTitle(fullStory, entriesByMalId, knownMetaByMalId)}`;
  }

  // 5. Original entry that leads into a sequel -> "Prequel of X"
  const sequel = firstOf("sequel");
  if (sequel) {
    return `Prequel of ${resolveDisplayTitle(sequel, entriesByMalId, knownMetaByMalId)}`;
  }

  // 6. Spin-off
  const spinOff = firstOf("spin_off");
  if (spinOff) {
    return `Spin-off from ${resolveDisplayTitle(spinOff, entriesByMalId, knownMetaByMalId)}`;
  }

  // 7. Alternative version / setting
  const altVersion = firstOf("alternative_version");
  if (altVersion) {
    return `Alt version of ${resolveDisplayTitle(altVersion, entriesByMalId, knownMetaByMalId)}`;
  }

  const altSetting = firstOf("alternative_setting");
  if (altSetting) {
    return `Alt setting of ${resolveDisplayTitle(altSetting, entriesByMalId, knownMetaByMalId)}`;
  }

  // 8. Summary link: linked entry summarizes THIS entry -> this entry is the full story
  const summary = firstOf("summary");
  if (summary) {
    return `Full story of ${resolveDisplayTitle(summary, entriesByMalId, knownMetaByMalId)}`;
  }

  // 9. Side story (when this entry itself has a side story)
  const sideStory = firstOf("side_story");
  if (sideStory) {
    return `Main story of ${resolveDisplayTitle(sideStory, entriesByMalId, knownMetaByMalId)}`;
  }

  // 10. Shared characters (neutral relationship without implying derivative direction)
  const character = firstOf("character");
  if (character) {
    return `Shares characters with ${resolveDisplayTitle(character, entriesByMalId, knownMetaByMalId)}`;
  }

  // 11. Other / fallback neutral relation:
  // Ignore links pointing to promotional media (music videos, PVs, CMs) from non-promotional anime.
  // For main TV/Movie entries, MAL's "other" relation is overwhelmingly OP/ED music videos or CMs,
  // so only surface an "other" relation when the target is known to be a non-promotional anime.
  const fallbackCandidates = byType.get("other") ?? entry.relatedAnime;
  const isMainSeries = MAIN_SERIES_MEDIA_TYPES.has(mediaType);

  for (const candidate of fallbackCandidates) {
    const targetMeta = lookupTargetMetadata(candidate.malAnimeId, entriesByMalId, knownMetaByMalId);
    const targetType = normalizeMediaType(targetMeta?.mediaType);

    if (targetType && isPromotionalMediaType(targetType)) {
      continue;
    }
    if (isMainSeries && (!targetMeta || !targetType)) {
      continue;
    }
    return `Related to ${resolveDisplayTitle(candidate, entriesByMalId, knownMetaByMalId)}`;
  }

  return null;
}

/**
 * Computes relation summaries for an anime library in O(N).
 */
export function computeAllRelationSummaries(
  entries: readonly RelationGraphEntry[],
  knownMetaByMalId?: ReadonlyMap<number, RelationTargetMetadata>
): Map<number, string | null> {
  const byMalId = new Map<number, RelationGraphEntry>();
  for (const entry of entries) {
    byMalId.set(entry.malAnimeId, entry);
  }

  const result = new Map<number, string | null>();
  for (const entry of entries) {
    result.set(entry.malAnimeId, computeRelationSummary(entry, byMalId, knownMetaByMalId));
  }
  return result;
}
