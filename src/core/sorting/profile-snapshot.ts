import type { CategoryStat, ProfileStatsSummary } from "./profile-stats";

export const PROFILE_AUTO_RELOAD_MS = 24 * 60 * 60 * 1000;
export const PROFILE_MANUAL_COOLDOWN_MS = 6 * 60 * 60 * 1000;

export const SHARE_CARD_KINDS = [
  "champions",
  "taste-dna",
  "arena-milestone",
  "overview",
] as const;

export type ShareCardKind = (typeof SHARE_CARD_KINDS)[number];
export type ShareAspectRatio = "4:5" | "9:16";
export type ShareCardTheme = "light" | "dark";

export interface ManualRefreshState {
  canRefresh: boolean;
  remainingMs: number;
  nextAvailableAtMs: number | null;
  bypassedByDevMode: boolean;
}

export interface ProfileSnapshotDiff {
  hasChanges: boolean;
  comparisonsDelta: number;
  uniqueComparedDelta: number;
  upsetDelta: number;
  personaChanged: boolean;
  topChampionChanged: boolean;
  newTopChampionTitle: string | null;
  topStudioChanged: boolean;
  newTopStudio: string | null;
  topGenreChanged: boolean;
  newTopGenre: string | null;
  topEraChanged: boolean;
  newTopEra: string | null;
  freshAreas: ShareCardKind[];
  highlights: string[];
}

export interface ShareCardDescriptor {
  kind: ShareCardKind;
  label: string;
  shortLabel: string;
  description: string;
  isFresh: boolean;
  freshBadge: string | null;
}

export interface ShareCardTextInput {
  username: string;
  stats: ProfileStatsSummary;
  snapshotDateIso: string;
  publicProfileUrl: string;
  diff: ProfileSnapshotDiff | null;
}

const CARD_META: Record<
  ShareCardKind,
  { label: string; shortLabel: string; description: string }
> = {
  champions: {
    label: "Top Champions & Hot Takes",
    shortLabel: "Champions",
    description: "Your #1–#3 winning anime plus top giant-slayer upset.",
  },
  "taste-dna": {
    label: "Taste DNA",
    shortLabel: "Taste DNA",
    description: "Top studios, signature genres, and favorite anime era.",
  },
  "arena-milestone": {
    label: "Arena Milestone",
    shortLabel: "Milestone",
    description: "Pairwise battles, coverage %, hot-take rate, and watch hours.",
  },
  overview: {
    label: "Compact Zine Card",
    shortLabel: "Overview",
    description: "All-in-one snapshot with persona, #1 pick, and core DNA.",
  },
};

const MEDIA_LABEL_MAP: Record<string, string> = {
  tv: "TV",
  movie: "Movie",
  ova: "OVA",
  ona: "ONA",
  special: "Special",
  music: "Music",
  tv_special: "TV Special",
};

const SOURCE_LABEL_MAP: Record<string, string> = {
  manga: "Manga",
  light_novel: "Light Novel",
  original: "Original",
  visual_novel: "Visual Novel",
  web_manga: "Web Manga",
  web_novel: "Web Novel",
  game: "Game",
  novel: "Novel",
  "4_koma_manga": "4-Koma",
};

export function formatCategoryKeyLabel(key: string): string {
  const lower = key.toLowerCase();
  if (MEDIA_LABEL_MAP[lower]) {
    return MEDIA_LABEL_MAP[lower]!;
  }
  if (SOURCE_LABEL_MAP[lower]) {
    return SOURCE_LABEL_MAP[lower]!;
  }
  return key
    .split("_")
    .map((part) => (part.length > 0 ? `${part[0]!.toUpperCase()}${part.slice(1)}` : part))
    .join(" ");
}

export function shouldAutoReloadSnapshot(
  refreshedAtMs: number | null,
  nowMs: number
): boolean {
  if (refreshedAtMs === null) {
    return true;
  }
  return nowMs - refreshedAtMs >= PROFILE_AUTO_RELOAD_MS;
}

export function getManualRefreshState(
  refreshedAtMs: number | null,
  nowMs: number,
  bypassCooldown: boolean
): ManualRefreshState {
  if (bypassCooldown) {
    return {
      canRefresh: true,
      remainingMs: 0,
      nextAvailableAtMs: null,
      bypassedByDevMode: true,
    };
  }

  if (refreshedAtMs === null) {
    return {
      canRefresh: true,
      remainingMs: 0,
      nextAvailableAtMs: null,
      bypassedByDevMode: false,
    };
  }

  const elapsed = nowMs - refreshedAtMs;
  if (elapsed >= PROFILE_MANUAL_COOLDOWN_MS) {
    return {
      canRefresh: true,
      remainingMs: 0,
      nextAvailableAtMs: null,
      bypassedByDevMode: false,
    };
  }

  const remainingMs = Math.max(1, PROFILE_MANUAL_COOLDOWN_MS - elapsed);
  return {
    canRefresh: false,
    remainingMs,
    nextAvailableAtMs: refreshedAtMs + PROFILE_MANUAL_COOLDOWN_MS,
    bypassedByDevMode: false,
  };
}

export function formatCooldownDuration(remainingMs: number): string {
  if (remainingMs <= 0) {
    return "Ready";
  }
  const totalMinutes = Math.ceil(remainingMs / 60_000);
  if (totalMinutes < 1) {
    return "< 1m";
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) {
    return `${minutes}m`;
  }
  if (minutes === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${minutes}m`;
}

function fnv1a32(input: string, seed: number): number {
  let hash = seed >>> 0;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function summarizeCategoriesForHash(items: readonly CategoryStat[]): string {
  return items
    .map((item) => `${item.key}:${item.wins}:${item.losses}:${item.entryCount}`)
    .join("|");
}

/**
 * Pure deterministic 64-bit fingerprint of a ProfileStatsSummary.
 * Produces identical output across Node, Edge, and browser runtimes.
 */
export function computeProfileStatsHash(stats: ProfileStatsSummary): string {
  const canonical = JSON.stringify({
    e: stats.totalEntries,
    u: stats.uniqueComparedEntries,
    c: stats.totalComparisons,
    p: stats.totalPossiblePairs,
    lh: stats.totalLibraryHours,
    ch: stats.totalComparedHours,
    persona: `${stats.persona.title}|${stats.persona.tagline}|${stats.persona.accent}`,
    top: stats.topChosenCards.map((x) => `${x.anime.id}:${x.wins}:${x.losses}`),
    undefeated: stats.undefeatedCards.map((x) => `${x.anime.id}:${x.wins}`),
    contrarian: [
      stats.contrarian.evaluatedComparisons,
      stats.contrarian.consensusWins,
      stats.contrarian.contrarianWins,
      stats.contrarian.biggestUpsets.map((u) => `${u.winner.id}>${u.loser.id}:${u.upsetMargin}`),
    ],
    years: summarizeCategoriesForHash(stats.topYears),
    eras: summarizeCategoriesForHash(stats.eraBreakdown),
    seasons: summarizeCategoriesForHash(stats.seasonAffinity),
    media: summarizeCategoriesForHash(stats.mediaTypeStats),
    sources: summarizeCategoriesForHash(stats.sourceStats),
    studios: summarizeCategoriesForHash(stats.topStudios),
    genres: summarizeCategoriesForHash(stats.topGenres),
    len: [
      stats.lengthProfile.avgWinnerRuntimeMinutes,
      stats.lengthProfile.avgLoserRuntimeMinutes,
      summarizeCategoriesForHash(stats.lengthProfile.buckets),
    ],
    tiers: stats.tierSummaries.map(
      (t) => `${t.score}:${t.itemCount}:${t.comparedEntryCount}:${t.completedPairs}:${t.totalPairs}`
    ),
  });

  const hi = fnv1a32(canonical, 2166136261);
  const lo = fnv1a32(`v2:${canonical}`, 3735928559);
  return `${hi.toString(16).padStart(8, "0")}${lo.toString(16).padStart(8, "0")}`;
}

function getBestEraKey(stats: ProfileStatsSummary): string | null {
  const ranked = [...stats.eraBreakdown]
    .filter((item) => item.wins > 0)
    .sort((a, b) => b.wins - a.wins || b.winRate - a.winRate);
  return ranked[0]?.key ?? stats.eraBreakdown[0]?.key ?? null;
}

export function diffProfileSnapshots(
  previous: ProfileStatsSummary | null,
  next: ProfileStatsSummary
): ProfileSnapshotDiff {
  const nextChampion = next.topChosenCards[0]?.anime.titleEn ?? null;
  const nextStudio = next.topStudios[0]?.key ?? null;
  const nextGenre = next.topGenres[0]?.key ?? null;
  const nextEra = getBestEraKey(next);

  if (!previous) {
    const freshAreas: ShareCardKind[] = [];
    if (next.topChosenCards.length > 0 || next.contrarian.biggestUpsets.length > 0) {
      freshAreas.push("champions");
    }
    if (next.topStudios.length > 0 || next.topGenres.length > 0) {
      freshAreas.push("taste-dna");
    }
    freshAreas.push("arena-milestone", "overview");

    const highlights: string[] = [];
    if (next.totalComparisons > 0) {
      highlights.push(`${next.totalComparisons.toLocaleString()} matchups captured`);
    }
    if (nextChampion) {
      highlights.push(`#1 Champion: ${nextChampion}`);
    }
    if (nextStudio) {
      highlights.push(`Top Studio: ${nextStudio}`);
    }

    return {
      hasChanges: true,
      comparisonsDelta: next.totalComparisons,
      uniqueComparedDelta: next.uniqueComparedEntries,
      upsetDelta: next.contrarian.contrarianWins,
      personaChanged: false,
      topChampionChanged: nextChampion !== null,
      newTopChampionTitle: nextChampion,
      topStudioChanged: nextStudio !== null,
      newTopStudio: nextStudio,
      topGenreChanged: nextGenre !== null,
      newTopGenre: nextGenre,
      topEraChanged: nextEra !== null,
      newTopEra: nextEra,
      freshAreas,
      highlights: highlights.slice(0, 3),
    };
  }

  const prevHash = computeProfileStatsHash(previous);
  const nextHash = computeProfileStatsHash(next);
  if (prevHash === nextHash) {
    return {
      hasChanges: false,
      comparisonsDelta: 0,
      uniqueComparedDelta: 0,
      upsetDelta: 0,
      personaChanged: false,
      topChampionChanged: false,
      newTopChampionTitle: null,
      topStudioChanged: false,
      newTopStudio: null,
      topGenreChanged: false,
      newTopGenre: null,
      topEraChanged: false,
      newTopEra: null,
      freshAreas: [],
      highlights: [],
    };
  }

  const prevChampionId = previous.topChosenCards[0]?.anime.id ?? null;
  const nextChampionId = next.topChosenCards[0]?.anime.id ?? null;
  const topChampionChanged = prevChampionId !== nextChampionId && nextChampion !== null;

  const prevTop3Sig = previous.topChosenCards
    .slice(0, 3)
    .map((c) => `${c.anime.id}:${c.wins}`)
    .join(",");
  const nextTop3Sig = next.topChosenCards
    .slice(0, 3)
    .map((c) => `${c.anime.id}:${c.wins}`)
    .join(",");
  const championsSectionChanged =
    prevTop3Sig !== nextTop3Sig ||
    previous.contrarian.biggestUpsets[0]?.winner.id !==
      next.contrarian.biggestUpsets[0]?.winner.id ||
    previous.undefeatedCards.length !== next.undefeatedCards.length;

  const prevStudio = previous.topStudios[0]?.key ?? null;
  const prevGenre = previous.topGenres[0]?.key ?? null;
  const prevEra = getBestEraKey(previous);
  const topStudioChanged = prevStudio !== nextStudio && nextStudio !== null;
  const topGenreChanged = prevGenre !== nextGenre && nextGenre !== null;
  const topEraChanged = prevEra !== nextEra && nextEra !== null;

  const tasteDnaChanged =
    topStudioChanged ||
    topGenreChanged ||
    topEraChanged ||
    summarizeCategoriesForHash(previous.topStudios.slice(0, 3)) !==
      summarizeCategoriesForHash(next.topStudios.slice(0, 3)) ||
    summarizeCategoriesForHash(previous.topGenres.slice(0, 3)) !==
      summarizeCategoriesForHash(next.topGenres.slice(0, 3));

  const comparisonsDelta = next.totalComparisons - previous.totalComparisons;
  const uniqueComparedDelta = next.uniqueComparedEntries - previous.uniqueComparedEntries;
  const upsetDelta = next.contrarian.contrarianWins - previous.contrarian.contrarianWins;
  const personaChanged = previous.persona.title !== next.persona.title;

  const milestoneChanged =
    comparisonsDelta !== 0 ||
    uniqueComparedDelta !== 0 ||
    upsetDelta !== 0 ||
    previous.totalLibraryHours !== next.totalLibraryHours;

  const freshAreas: ShareCardKind[] = [];
  if (topChampionChanged || championsSectionChanged) {
    freshAreas.push("champions");
  }
  if (tasteDnaChanged) {
    freshAreas.push("taste-dna");
  }
  if (milestoneChanged) {
    freshAreas.push("arena-milestone");
  }
  if (personaChanged || freshAreas.length === 0) {
    freshAreas.push("overview");
  }

  const highlights: string[] = [];
  if (personaChanged) {
    highlights.push(`New Persona: ${next.persona.title}`);
  }
  if (topChampionChanged && nextChampion) {
    highlights.push(`New #1 Champion: ${nextChampion}`);
  }
  if (comparisonsDelta > 0) {
    highlights.push(`+${comparisonsDelta.toLocaleString()} new battles`);
  }
  if (topStudioChanged && nextStudio) {
    highlights.push(`New Top Studio: ${nextStudio}`);
  }
  if (topGenreChanged && nextGenre) {
    highlights.push(`New Top Genre: ${nextGenre}`);
  }
  if (upsetDelta > 0) {
    highlights.push(`+${upsetDelta} new hot-take upset${upsetDelta === 1 ? "" : "s"}`);
  }
  if (highlights.length === 0) {
    highlights.push("Profile snapshot refreshed with latest rankings");
  }

  return {
    hasChanges: true,
    comparisonsDelta,
    uniqueComparedDelta,
    upsetDelta,
    personaChanged,
    topChampionChanged,
    newTopChampionTitle: topChampionChanged ? nextChampion : null,
    topStudioChanged,
    newTopStudio: topStudioChanged ? nextStudio : null,
    topGenreChanged,
    newTopGenre: topGenreChanged ? nextGenre : null,
    topEraChanged,
    newTopEra: topEraChanged ? nextEra : null,
    freshAreas,
    highlights: highlights.slice(0, 3),
  };
}

function getFreshBadgeForCard(
  kind: ShareCardKind,
  diff: ProfileSnapshotDiff | null
): string | null {
  if (!diff || !diff.hasChanges || !diff.freshAreas.includes(kind)) {
    return null;
  }
  if (kind === "champions") {
    if (diff.topChampionChanged) return "NEW #1";
    if (diff.upsetDelta > 0) return `+${diff.upsetDelta} UPSET`;
    return "UPDATED";
  }
  if (kind === "taste-dna") {
    if (diff.topStudioChanged) return "NEW STUDIO";
    if (diff.topGenreChanged) return "NEW GENRE";
    return "UPDATED";
  }
  if (kind === "arena-milestone") {
    if (diff.comparisonsDelta > 0) return `+${diff.comparisonsDelta} PICKS`;
    return "UPDATED";
  }
  if (diff.personaChanged) {
    return "NEW PERSONA";
  }
  return "UPDATED";
}

export function orderShareCards(diff: ProfileSnapshotDiff | null): ShareCardDescriptor[] {
  const freshOrder = diff?.hasChanges ? diff.freshAreas : [];
  const orderedKinds: ShareCardKind[] = [];

  for (const kind of freshOrder) {
    if (SHARE_CARD_KINDS.includes(kind) && !orderedKinds.includes(kind)) {
      orderedKinds.push(kind);
    }
  }
  for (const kind of SHARE_CARD_KINDS) {
    if (!orderedKinds.includes(kind)) {
      orderedKinds.push(kind);
    }
  }

  return orderedKinds.map((kind) => {
    const meta = CARD_META[kind];
    const badge = getFreshBadgeForCard(kind, diff);
    return {
      kind,
      label: meta.label,
      shortLabel: meta.shortLabel,
      description: meta.description,
      isFresh: badge !== null,
      freshBadge: badge,
    };
  });
}

export function makeShareUpdateToken(statsHash: string, statsUpdatedAtIso: string): string {
  return `${statsHash}:${statsUpdatedAtIso}`;
}

export function isShareUpdateUnacknowledged(
  currentToken: string,
  acknowledgedToken: string | null
): boolean {
  if (!currentToken) {
    return false;
  }
  return acknowledgedToken !== currentToken;
}

export function formatSnapshotDateShort(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString.slice(0, 10);
  }
  return parsed.toISOString().slice(0, 10);
}

export function formatShareCardText(kind: ShareCardKind, input: ShareCardTextInput): string {
  const { username, stats, snapshotDateIso, publicProfileUrl, diff } = input;
  const dateLabel = formatSnapshotDateShort(snapshotDateIso);
  const header = `${username}'s Anime Taste Snapshot (${dateLabel})`;
  const footer = `Full static profile: ${publicProfileUrl}`;

  if (kind === "champions") {
    const lines: string[] = [
      `🏆 ${header}`,
      `Persona: ${stats.persona.title}`,
      "",
      "Top Ranked Champions:",
    ];

    const top3 = stats.topChosenCards.slice(0, 3);
    if (top3.length === 0) {
      lines.push("• No matchups recorded yet — ready to start sorting!");
    } else {
      top3.forEach((entry, idx) => {
        lines.push(
          `#${idx + 1} ${entry.anime.titleEn} — ${entry.wins}W-${entry.losses}L (${entry.winRate}%)`
        );
      });
    }

    const upset = stats.contrarian.biggestUpsets[0];
    if (upset) {
      lines.push(
        "",
        `🔥 Biggest Giant Slayer: ${upset.winner.titleEn} (MAL ${upset.winnerMeanScore.toFixed(2)}) beat ${upset.loser.titleEn} (MAL ${upset.loserMeanScore.toFixed(2)}) [+${upset.upsetMargin.toFixed(2)}]`
      );
    }

    lines.push("", footer);
    return lines.join("\n");
  }

  if (kind === "taste-dna") {
    const studios = stats.topStudios
      .slice(0, 3)
      .map((s) => `${s.key} (${s.winRate}%)`)
      .join(" • ");
    const genres = stats.topGenres
      .slice(0, 3)
      .map((g) => `${g.key} (${g.winRate}%)`)
      .join(" • ");
    const bestEra = getBestEraKey(stats);
    const bestSeason = [...stats.seasonAffinity].sort(
      (a, b) => b.wins - a.wins || b.winRate - a.winRate
    )[0];

    const lines: string[] = [
      `🧬 ${header} — Taste DNA`,
      `Persona: ${stats.persona.title}`,
      "",
      `Studios: ${studios || "Uncharted yet"}`,
      `Genres: ${genres || "Uncharted yet"}`,
      `Favorite Era: ${bestEra ?? "Balanced"}${bestSeason ? ` • Peak Season: ${bestSeason.key} (${bestSeason.winRate}%)` : ""}`,
      "",
      footer,
    ];
    return lines.join("\n");
  }

  if (kind === "arena-milestone") {
    const topMedia = stats.mediaTypeStats[0];
    const topSource = stats.sourceStats[0];
    const hotTake =
      stats.contrarian.evaluatedComparisons > 0
        ? `${stats.contrarian.contrarianPercent}% (${stats.contrarian.contrarianWins} upsets)`
        : "Not evaluated yet";

    const lines: string[] = [
      `⚔️ ${header} — Arena Milestone`,
      `Persona: ${stats.persona.title}`,
      "",
      `• Pairwise Decisions: ${stats.totalComparisons.toLocaleString()}${diff && diff.comparisonsDelta > 0 ? ` (+${diff.comparisonsDelta} new)` : ""}`,
      `• Library Compared: ${stats.uniqueComparedPercent}% (${stats.uniqueComparedEntries}/${stats.totalEntries} anime)`,
      `• Hot-Take Index: ${hotTake}`,
      `• Watch Time Logged: ${stats.totalLibraryHours.toLocaleString()}h (${stats.totalComparedHours.toLocaleString()}h compared)`,
    ];

    if (topMedia || topSource) {
      const splitParts: string[] = [];
      if (topMedia) {
        splitParts.push(`Top Format: ${formatCategoryKeyLabel(topMedia.key)} (${topMedia.winRate}%)`);
      }
      if (topSource) {
        splitParts.push(`Top Source: ${formatCategoryKeyLabel(topSource.key)} (${topSource.winRate}%)`);
      }
      lines.push(`• ${splitParts.join(" | ")}`);
    }

    lines.push("", footer);
    return lines.join("\n");
  }

  // Compact Overview
  const champ = stats.topChosenCards[0];
  const studio = stats.topStudios[0];
  const genre = stats.topGenres[0];
  const era = getBestEraKey(stats);

  const lines: string[] = [
    `⚡ ${header}`,
    `Persona: ${stats.persona.title} — ${stats.persona.tagline}`,
    "",
    `• ${stats.totalComparisons.toLocaleString()} battles | ${stats.uniqueComparedPercent}% library compared | ${stats.contrarian.evaluatedComparisons > 0 ? `${stats.contrarian.contrarianPercent}% hot-take` : `${stats.totalLibraryHours.toLocaleString()}h logged`}`,
    `• #1 Champion: ${champ ? `${champ.anime.titleEn} (${champ.wins}W-${champ.losses}L)` : "Unclaimed"}`,
    `• Taste DNA: ${studio ? studio.key : "—"} • ${genre ? genre.key : "—"} • ${era ?? "All Eras"}`,
    "",
    footer,
  ];
  return lines.join("\n");
}
