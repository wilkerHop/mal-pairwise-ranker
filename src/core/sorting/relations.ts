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
export const MAX_RELATION_CHAIN_DEPTH = 20;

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
 * MAL's `related_anime` links (e.g., "3rd entry of X", "Sequel of X", "Prequel of X",
 * "Music from X", "Side story of X", "Spin-off from X", "Full story of X").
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
      const rootTitle = resolveDisplayTitle(currentRef, entriesByMalId);
      return `${formatOrdinal(steps + 1)} entry of ${rootTitle}`;
    }

    return `Sequel of ${resolveDisplayTitle(directPrequel, entriesByMalId)}`;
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

  // 8. Summary link: linked entry summarizes THIS entry -> this entry is the full story
  const summary = firstOf("summary");
  if (summary) {
    return `Full story of ${resolveDisplayTitle(summary, entriesByMalId)}`;
  }

  // 9. Side story (when this entry itself has a side story)
  const sideStory = firstOf("side_story");
  if (sideStory) {
    return `Main story of ${resolveDisplayTitle(sideStory, entriesByMalId)}`;
  }

  // 10. Shared characters (neutral relationship without implying derivative direction)
  const character = firstOf("character");
  if (character) {
    return `Shares characters with ${resolveDisplayTitle(character, entriesByMalId)}`;
  }

  // 11. Other / fallback neutral relation
  const other = firstOf("other") ?? entry.relatedAnime[0]!;
  return `Related to ${resolveDisplayTitle(other, entriesByMalId)}`;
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
