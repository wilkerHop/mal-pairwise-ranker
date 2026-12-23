export interface RelatedAnimeRef {
  readonly malAnimeId: number;
  readonly title: string;
  readonly relationType: string;
}

export interface RelationGraphEntry {
  readonly malAnimeId: number;
  readonly titleEn: string;
  readonly titleMain: string;
  readonly mediaType: string | null;
  readonly relatedAnime: readonly RelatedAnimeRef[];
}

const MAX_RELATED_TITLE_LENGTH = 36;
const MAX_CHAIN_DEPTH = 20;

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

function resolveDisplayTitle(
  ref: RelatedAnimeRef,
  entriesByMalId: ReadonlyMap<number, RelationGraphEntry>
): string {
  const known = entriesByMalId.get(ref.malAnimeId);
  const title = known ? known.titleEn || known.titleMain : ref.title;
  return truncateTitle(title);
}

function normalizeRelationType(raw: string): string {
  return raw.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

/**
 * Computes a concise human-readable relation description for an anime card based on
 * MAL's `related_anime` links (e.g., "3rd entry of X", "Prequel of X", "Music from X",
 * "Side story of X", "Spin-off from X", "X's spawn").
 */
export function computeRelationSummary(
  entry: RelationGraphEntry,
  entriesByMalId: ReadonlyMap<number, RelationGraphEntry>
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

  const mediaType = (entry.mediaType ?? "").trim().toLowerCase();

  // 1. Music entries tied to a franchise/anime
  if (mediaType === "music") {
    const target =
      firstOf("parent_story", "other", "character", "side_story", "prequel", "sequel") ??
      entry.relatedAnime[0]!;
    return `Music from ${resolveDisplayTitle(target, entriesByMalId)}`;
  }

  // 2. Sequel chain: trace prequels back to the root entry ("2nd entry of X", "3rd entry of X", ...)
  const directPrequel = firstOf("prequel");
  if (directPrequel) {
    const visited = new Set<number>([entry.malAnimeId]);
    let steps = 0;
    let currentRef: RelatedAnimeRef = directPrequel;

    while (steps < MAX_CHAIN_DEPTH) {
      steps += 1;
      if (visited.has(currentRef.malAnimeId)) {
        break;
      }
      visited.add(currentRef.malAnimeId);
      const prevNode = entriesByMalId.get(currentRef.malAnimeId);
      if (!prevNode) {
        break;
      }
      const nextPrequel = prevNode.relatedAnime.find(
        (r) => normalizeRelationType(r.relationType) === "prequel"
      );
      if (!nextPrequel) {
        break;
      }
      currentRef = nextPrequel;
    }

    const rootTitle = resolveDisplayTitle(currentRef, entriesByMalId);
    return `${formatOrdinal(steps + 1)} entry of ${rootTitle}`;
  }

  // 3. Parent story -> this entry is a side story of the parent
  const parentStory = firstOf("parent_story");
  if (parentStory) {
    return `Side story of ${resolveDisplayTitle(parentStory, entriesByMalId)}`;
  }

  // 4. Full story -> this entry is a summary/recap of the full story
  const fullStory = firstOf("full_story");
  if (fullStory) {
    return `Summary of ${resolveDisplayTitle(fullStory, entriesByMalId)}`;
  }

  // 5. Original entry that leads into a sequel -> "Prequel of X"
  const sequel = firstOf("sequel");
  if (sequel) {
    return `Prequel of ${resolveDisplayTitle(sequel, entriesByMalId)}`;
  }

  // 6. Spin-off
  const spinOff = firstOf("spin_off");
  if (spinOff) {
    return `Spin-off from ${resolveDisplayTitle(spinOff, entriesByMalId)}`;
  }

  // 7. Alternative version / setting
  const altVersion = firstOf("alternative_version");
  if (altVersion) {
    return `Alt version of ${resolveDisplayTitle(altVersion, entriesByMalId)}`;
  }

  const altSetting = firstOf("alternative_setting");
  if (altSetting) {
    return `Alt setting of ${resolveDisplayTitle(altSetting, entriesByMalId)}`;
  }

  // 8. Summary link
  const summary = firstOf("summary");
  if (summary) {
    return `Summary of ${resolveDisplayTitle(summary, entriesByMalId)}`;
  }

  // 9. Side story (when this entry itself has a side story)
  const sideStory = firstOf("side_story");
  if (sideStory) {
    return `Main story of ${resolveDisplayTitle(sideStory, entriesByMalId)}`;
  }

  // 10. Character / Other / derivative spawn
  const spawn = firstOf("character", "other") ?? entry.relatedAnime[0]!;
  return `${resolveDisplayTitle(spawn, entriesByMalId)}'s spawn`;
}

/**
 * Computes relation summaries for an entire synced anime library in O(N).
 */
export function computeAllRelationSummaries(
  entries: readonly RelationGraphEntry[]
): Map<number, string | null> {
  const byMalId = new Map<number, RelationGraphEntry>();
  for (const entry of entries) {
    byMalId.set(entry.malAnimeId, entry);
  }

  const result = new Map<number, string | null>();
  for (const entry of entries) {
    result.set(entry.malAnimeId, computeRelationSummary(entry, byMalId));
  }
  return result;
}
