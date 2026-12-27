export interface RelatedAnimeRef {
  readonly malAnimeId: number;
  readonly title: string;
  readonly relationType: string;
}

export interface RelationTargetMetadata {
  readonly titleEn: string;
  readonly titleMain: string;
  readonly mediaType: string | null;
  readonly seasonYear?: number | null;
  readonly season?: string | null;
  readonly startDate?: string | null;
}

export interface RelationGraphEntry extends RelationTargetMetadata {
  readonly malAnimeId: number;
  readonly relatedAnime: readonly RelatedAnimeRef[];
}

const MAX_RELATED_TITLE_LENGTH = 36;
export const MAX_RELATION_CHAIN_DEPTH = 20;

const PROMOTIONAL_MEDIA_TYPES = new Set(["music", "pv", "cm"]);
const MAIN_SERIES_MEDIA_TYPES = new Set(["tv", "movie"]);

const SEASON_RANK: Readonly<Record<string, number>> = {
  winter: 1,
  spring: 2,
  summer: 3,
  fall: 4,
};

const START_DATE_PATTERN = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;
const TRAILING_YEAR_PATTERN = /^(.*?)\s*\((\d{4})\)$/;
const LEGACY_SEQUEL_PREQUEL_PREFIX = /^(?:\d+(?:st|nd|rd|th) entry|Prequel|Sequel) of /;
/**
 * Version marker persisted on already-checked sequel/prequel summaries whose target
 * genuinely lacks release date metadata on MAL, distinguishing them from legacy
 * pre-chronological rows without requiring a database schema migration.
 * Always stripped at read boundaries via `decodePersistedRelationSummary`.
 */
export const CHECKED_UNDATED_RELATION_PREFIX = "[v2] ";

interface ParsedReleaseDate {
  readonly year: number;
  readonly explicitSeasonOrder: number | null;
  readonly month: number | null;
  readonly day: number | null;
}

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

function monthToSeasonOrder(month: number): number | null {
  if (month >= 1 && month <= 3) return 1;
  if (month >= 4 && month <= 6) return 2;
  if (month >= 7 && month <= 9) return 3;
  if (month >= 10 && month <= 12) return 4;
  return null;
}

function parseReleaseDate(meta: RelationTargetMetadata | undefined): ParsedReleaseDate | null {
  if (!meta) {
    return null;
  }

  let dateYear: number | null = null;
  let month: number | null = null;
  let day: number | null = null;

  if (meta.startDate) {
    const match = START_DATE_PATTERN.exec(meta.startDate.trim());
    if (match) {
      const parsedYear = Number(match[1]);
      if (Number.isInteger(parsedYear) && parsedYear > 0) {
        dateYear = parsedYear;
        if (match[2]) {
          const parsedMonth = Number(match[2]);
          if (parsedMonth >= 1 && parsedMonth <= 12) {
            month = parsedMonth;
          }
        }
        if (match[3]) {
          const parsedDay = Number(match[3]);
          if (parsedDay >= 1 && parsedDay <= 31) {
            day = parsedDay;
          }
        }
      }
    }
  }

  const seasonYear =
    typeof meta.seasonYear === "number" &&
    Number.isInteger(meta.seasonYear) &&
    meta.seasonYear > 0
      ? meta.seasonYear
      : null;

  const year = seasonYear ?? dateYear;
  if (year === null) {
    return null;
  }

  const normalizedSeason = (meta.season ?? "").trim().toLowerCase();
  const explicitSeasonOrder = SEASON_RANK[normalizedSeason] ?? null;
  const dateMatchesYear = dateYear === year;

  return {
    year,
    explicitSeasonOrder,
    month: dateMatchesYear ? month : null,
    day: dateMatchesYear ? day : null,
  };
}

/**
 * Compares two anime entries chronologically by release timing (`seasonYear`/`season`/`startDate`).
 * Returns negative if `a` aired earlier than `b`, positive if `a` aired later than `b`,
 * `0` if tied/indistinguishable within the same year, or `null` if either lacks release info.
 */
export function compareReleaseOrder(
  a: RelationTargetMetadata | undefined,
  b: RelationTargetMetadata | undefined
): number | null {
  const dateA = parseReleaseDate(a);
  const dateB = parseReleaseDate(b);
  if (!dateA || !dateB) {
    return null;
  }

  if (dateA.year !== dateB.year) {
    return dateA.year - dateB.year;
  }

  if (
    dateA.explicitSeasonOrder !== null &&
    dateB.explicitSeasonOrder !== null &&
    dateA.explicitSeasonOrder !== dateB.explicitSeasonOrder
  ) {
    return dateA.explicitSeasonOrder - dateB.explicitSeasonOrder;
  }

  if (dateA.month !== null && dateB.month !== null) {
    if (dateA.month !== dateB.month) {
      return dateA.month - dateB.month;
    }
    if (dateA.day !== null && dateB.day !== null && dateA.day !== dateB.day) {
      return dateA.day - dateB.day;
    }
  }

  const effectiveSeasonA =
    dateA.explicitSeasonOrder ?? (dateA.month !== null ? monthToSeasonOrder(dateA.month) : null);
  const effectiveSeasonB =
    dateB.explicitSeasonOrder ?? (dateB.month !== null ? monthToSeasonOrder(dateB.month) : null);

  if (
    effectiveSeasonA !== null &&
    effectiveSeasonB !== null &&
    effectiveSeasonA !== effectiveSeasonB
  ) {
    return effectiveSeasonA - effectiveSeasonB;
  }

  return 0;
}

const CHECKED_UNDATED_RELATION_MARKER = CHECKED_UNDATED_RELATION_PREFIX.trim();

/**
 * Detects cached sequel/prequel summaries written before chronological anchoring
 * (which lack a `(YYYY)` release year suffix and the checked-undated version marker)
 * so sync and on-demand resolvers can refresh them without looping on genuinely undated entries.
 */
export function isLegacyUnanchoredRelationSummary(summary: string | null | undefined): boolean {
  if (!summary) {
    return false;
  }
  const trimmed = summary.trim();
  if (
    trimmed === CHECKED_UNDATED_RELATION_MARKER ||
    trimmed.startsWith(CHECKED_UNDATED_RELATION_PREFIX)
  ) {
    return false;
  }
  return LEGACY_SEQUEL_PREQUEL_PREFIX.test(trimmed) && !TRAILING_YEAR_PATTERN.test(trimmed);
}

/**
 * Formats a freshly computed relation summary for database persistence, tagging
 * undated sequel/prequel outputs with `CHECKED_UNDATED_RELATION_PREFIX` so future
 * reads and syncs recognize them as already checked.
 */
export function encodePersistedRelationSummary(summary: string | null): string {
  if (summary === null) {
    return "";
  }
  const trimmed = summary.trim();
  if (trimmed.length === 0 || trimmed === CHECKED_UNDATED_RELATION_MARKER) {
    return "";
  }
  if (trimmed.startsWith(CHECKED_UNDATED_RELATION_PREFIX)) {
    return trimmed;
  }
  if (isLegacyUnanchoredRelationSummary(trimmed)) {
    return `${CHECKED_UNDATED_RELATION_PREFIX}${trimmed}`;
  }
  return trimmed;
}

/**
 * Converts a persisted `relationSummary` column value into a display-ready string,
 * stripping `CHECKED_UNDATED_RELATION_PREFIX` and normalizing empty sentinels to `null`.
 */
export function decodePersistedRelationSummary(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed === CHECKED_UNDATED_RELATION_MARKER) {
    return null;
  }
  if (trimmed.startsWith(CHECKED_UNDATED_RELATION_PREFIX)) {
    const stripped = trimmed.slice(CHECKED_UNDATED_RELATION_PREFIX.length).trim();
    return stripped.length > 0 ? stripped : null;
  }
  return trimmed;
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
  const fromGraph = entriesByMalId.get(malAnimeId);
  const fromKnown = knownMetaByMalId?.get(malAnimeId);
  if (!fromGraph) return fromKnown;
  if (!fromKnown) return fromGraph;
  return {
    titleEn: fromKnown.titleEn || fromGraph.titleEn,
    titleMain: fromKnown.titleMain || fromGraph.titleMain,
    mediaType: fromKnown.mediaType ?? fromGraph.mediaType,
    seasonYear: fromKnown.seasonYear ?? fromGraph.seasonYear ?? null,
    season: fromKnown.season ?? fromGraph.season ?? null,
    startDate: fromKnown.startDate ?? fromGraph.startDate ?? null,
  };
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

function resolveDisplayTitleWithYear(
  ref: RelatedAnimeRef,
  entriesByMalId: ReadonlyMap<number, RelationGraphEntry>,
  knownMetaByMalId?: ReadonlyMap<number, RelationTargetMetadata>
): string {
  const known = lookupTargetMetadata(ref.malAnimeId, entriesByMalId, knownMetaByMalId);
  const rawTitle = (known ? known.titleEn || known.titleMain : ref.title).trim();
  const releaseYear = parseReleaseDate(known)?.year ?? null;

  const existingYearMatch = TRAILING_YEAR_PATTERN.exec(rawTitle);
  if (existingYearMatch) {
    if (rawTitle.length <= MAX_RELATED_TITLE_LENGTH) {
      return rawTitle;
    }
    const base = existingYearMatch[1]?.trim() ?? "";
    const yearSuffix = ` (${existingYearMatch[2]})`;
    const maxBaseLength = Math.max(1, MAX_RELATED_TITLE_LENGTH - yearSuffix.length);
    const truncatedBase =
      base.length <= maxBaseLength ? base : `${base.slice(0, maxBaseLength - 1).trimEnd()}…`;
    return `${truncatedBase}${yearSuffix}`;
  }

  if (releaseYear === null) {
    return truncateTitle(rawTitle);
  }

  const yearSuffix = ` (${releaseYear})`;
  const maxBaseLength = Math.max(1, MAX_RELATED_TITLE_LENGTH - yearSuffix.length);
  const base =
    rawTitle.length <= maxBaseLength
      ? rawTitle
      : `${rawTitle.slice(0, maxBaseLength - 1).trimEnd()}…`;
  return `${base}${yearSuffix}`;
}

function isPromotionalMediaType(mediaType: string): boolean {
  return PROMOTIONAL_MEDIA_TYPES.has(mediaType);
}

/**
 * Computes a concise, high-relevance human-readable relation description for an anime card
 * based on MAL's `related_anime` links (e.g., "3rd entry of Jujutsu Kaisen (2020)",
 * "Sequel of X (2019)", "Prequel of Jujutsu Kaisen (2020)", "Music from X", "Side story of X",
 * "Spin-off from X", "Full story of X").
 *
 * Franchise sequel chains always anchor to the earliest chronologically released installment
 * by air date (`seasonYear` / `season` / `startDate`), so retroactive in-universe prequels
 * released later (such as *Jujutsu Kaisen 0* after *Jujutsu Kaisen*) never hijack root `#1`
 * or shift the sequel numbering of the main chain.
 *
 * - `entriesByMalId` contains entries whose `relatedAnime` graph is known (used for verified prequel chains).
 * - `knownMetaByMalId` optionally supplies title/mediaType/release metadata for the wider library so English titles,
 *   chronological years, and low-relevance promotional targets (music/PV/CM) are resolved accurately even when unfetched.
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

  const pickEarliestRef = (candidates: readonly RelatedAnimeRef[]): RelatedAnimeRef => {
    let best = candidates[0]!;
    let bestMeta = lookupTargetMetadata(best.malAnimeId, entriesByMalId, knownMetaByMalId);
    let bestHasDate = parseReleaseDate(bestMeta) !== null;
    for (let i = 1; i < candidates.length; i += 1) {
      const cand = candidates[i]!;
      const candMeta = lookupTargetMetadata(cand.malAnimeId, entriesByMalId, knownMetaByMalId);
      const candHasDate = parseReleaseDate(candMeta) !== null;
      const cmp = compareReleaseOrder(candMeta, bestMeta);
      if ((candHasDate && !bestHasDate) || (cmp !== null && cmp < 0)) {
        best = cand;
        bestMeta = candMeta;
        bestHasDate = candHasDate;
      }
    }
    return best;
  };

  const pickPrequelRef = (
    candidates: readonly RelatedAnimeRef[],
    currentMeta: RelationTargetMetadata | undefined
  ): RelatedAnimeRef | null => {
    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0]!;

    const nonLater: RelatedAnimeRef[] = [];
    for (const ref of candidates) {
      const refMeta = lookupTargetMetadata(ref.malAnimeId, entriesByMalId, knownMetaByMalId);
      const cmp = compareReleaseOrder(refMeta, currentMeta);
      if (cmp === null || cmp <= 0) {
        nonLater.push(ref);
      }
    }

    const pool = nonLater.length > 0 ? nonLater : candidates;
    return pickEarliestRef(pool);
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

  // 2. Sequel chain: walk prequel links and anchor to the earliest chronologically released entry.
  // Only emit an exact ordinal ("2nd/3rd entry of X (YYYY)") when traversal reaches a verified root
  // with no unfetched earlier predecessor, cycle, or depth overflow.
  const entryMeta = lookupTargetMetadata(entry.malAnimeId, entriesByMalId, knownMetaByMalId) ?? entry;
  const entryPrequels = byType.get("prequel") ?? [];
  const directPrequel = pickPrequelRef(entryPrequels, entryMeta);

  if (directPrequel) {
    interface ChainStep {
      readonly malAnimeId: number;
      readonly ref: RelatedAnimeRef;
      readonly meta: RelationTargetMetadata | undefined;
    }

    const chain: ChainStep[] = [
      {
        malAnimeId: entry.malAnimeId,
        ref: {
          malAnimeId: entry.malAnimeId,
          title: entryMeta.titleEn || entryMeta.titleMain,
          relationType: "self",
        },
        meta: entryMeta,
      },
    ];
    const visited = new Set<number>([entry.malAnimeId]);
    let currentRef: RelatedAnimeRef = directPrequel;
    let currentOwnerMeta: RelationTargetMetadata | undefined = entryMeta;
    let steps = 0;
    let verifiedRoot = false;
    let hitCycle = false;

    while (steps < MAX_RELATION_CHAIN_DEPTH) {
      if (visited.has(currentRef.malAnimeId)) {
        hitCycle = true;
        break;
      }

      const prevNode = entriesByMalId.get(currentRef.malAnimeId);
      const prevMeta = lookupTargetMetadata(
        currentRef.malAnimeId,
        entriesByMalId,
        knownMetaByMalId
      );

      if (!prevNode) {
        const cmpToOwner = compareReleaseOrder(prevMeta, currentOwnerMeta);
        if (cmpToOwner !== null && cmpToOwner > 0) {
          verifiedRoot = true;
        }
        break;
      }

      visited.add(currentRef.malAnimeId);
      steps += 1;
      chain.push({
        malAnimeId: currentRef.malAnimeId,
        ref: currentRef,
        meta: prevMeta,
      });

      const nextPrequels = prevNode.relatedAnime.filter(
        (r) => normalizeRelationType(r.relationType) === "prequel"
      );
      const nextPrequel = pickPrequelRef(nextPrequels, prevMeta);
      if (!nextPrequel) {
        verifiedRoot = true;
        break;
      }

      currentRef = nextPrequel;
      currentOwnerMeta = prevMeta;
    }

    if (verifiedRoot && !hitCycle) {
      let anchorIdx = chain.length - 1;
      for (let i = chain.length - 2; i >= 0; i -= 1) {
        const cmp = compareReleaseOrder(chain[i]!.meta, chain[anchorIdx]!.meta);
        if (cmp !== null && cmp < 0) {
          anchorIdx = i;
        }
      }

      if (anchorIdx > 0) {
        let ordinal = 2;
        for (let i = 1; i < anchorIdx; i += 1) {
          const cmpToEntry = compareReleaseOrder(chain[i]!.meta, entryMeta);
          if (cmpToEntry !== null && cmpToEntry > 0) {
            continue;
          }
          ordinal += 1;
        }
        const anchorStep = chain[anchorIdx]!;
        const rootTitle = resolveDisplayTitleWithYear(
          anchorStep.ref,
          entriesByMalId,
          knownMetaByMalId
        );
        return `${formatOrdinal(ordinal)} entry of ${rootTitle}`;
      }
      // If anchorIdx === 0, `entry` itself is the earliest chronologically released entry;
      // fall through so it is not falsely labeled as a sequel of a later-released prequel.
    } else {
      const directMeta = lookupTargetMetadata(
        directPrequel.malAnimeId,
        entriesByMalId,
        knownMetaByMalId
      );
      const cmpDirect = compareReleaseOrder(directMeta, entryMeta);
      if (cmpDirect === null || cmpDirect <= 0) {
        return `Sequel of ${resolveDisplayTitleWithYear(
          directPrequel,
          entriesByMalId,
          knownMetaByMalId
        )}`;
      }
    }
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

  // 5. Original entry or retroactive prequel that leads into a sequel -> "Prequel of X (YYYY)"
  const sequels = byType.get("sequel") ?? [];
  if (sequels.length > 0) {
    const bestSequel = pickEarliestRef(sequels);
    return `Prequel of ${resolveDisplayTitleWithYear(bestSequel, entriesByMalId, knownMetaByMalId)}`;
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
  const fallbackCandidates =
    byType.get("other") ??
    entry.relatedAnime.filter((rel) => normalizeRelationType(rel.relationType) !== "prequel");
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
