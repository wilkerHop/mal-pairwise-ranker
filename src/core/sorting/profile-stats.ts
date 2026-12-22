export interface ProfileAnimeInput {
  id: string;
  titleEn: string;
  titleJa: string;
  titleMain: string;
  posterUrl: string | null;
  season: string | null;
  seasonYear: number | null;
  studios: readonly string[];
  genres: readonly string[];
  malScore: number;
  meanScore: number | null;
  numEpisodes: number | null;
  averageEpisodeDuration: number | null;
  mediaType: string | null;
  source: string | null;
}

export interface ProfileComparisonInput {
  winnerId: string;
  loserId: string;
}

export interface ProfileTierInput {
  score: number;
  collectionId: string;
  collectionName: string;
  itemCount: number;
  comparedEntryCount: number;
  completedPairs: number;
  totalPairs: number;
}

export interface CategoryStat {
  key: string;
  wins: number;
  losses: number;
  totalAppearances: number;
  winRate: number;
  pickShare: number;
  entryCount: number;
}

export interface TopChosenCardStat {
  anime: ProfileAnimeInput;
  wins: number;
  losses: number;
  comparisons: number;
  winRate: number;
}

export interface GiantSlayerUpset {
  winner: ProfileAnimeInput;
  loser: ProfileAnimeInput;
  winnerMeanScore: number;
  loserMeanScore: number;
  upsetMargin: number;
}

export interface TastePersona {
  title: string;
  tagline: string;
  accent: "amber" | "cyan" | "fuchsia" | "emerald" | "rose";
}

export interface ProfileTierStat extends ProfileTierInput {
  comparedEntryPercent: number;
  pairsPercent: number;
}

export interface ProfileStatsSummary {
  totalEntries: number;
  uniqueComparedEntries: number;
  uniqueComparedPercent: number;
  totalComparisons: number;
  totalPossiblePairs: number;
  overallCompletionPercent: number;
  totalLibraryHours: number;
  totalComparedHours: number;
  persona: TastePersona;
  topChosenCards: TopChosenCardStat[];
  undefeatedCards: TopChosenCardStat[];
  contrarian: {
    evaluatedComparisons: number;
    consensusWins: number;
    contrarianWins: number;
    consensusPercent: number;
    contrarianPercent: number;
    biggestUpsets: GiantSlayerUpset[];
  };
  topYears: CategoryStat[];
  eraBreakdown: CategoryStat[];
  seasonAffinity: CategoryStat[];
  mediaTypeStats: CategoryStat[];
  sourceStats: CategoryStat[];
  topStudios: CategoryStat[];
  topGenres: CategoryStat[];
  lengthProfile: {
    buckets: CategoryStat[];
    avgWinnerRuntimeMinutes: number | null;
    avgLoserRuntimeMinutes: number | null;
    runtimeDiffMinutes: number | null;
  };
  tierSummaries: ProfileTierStat[];
}

interface BucketAccumulator {
  wins: number;
  losses: number;
  entryIds: Set<string>;
}

const SEASON_ORDER = ["Winter", "Spring", "Summer", "Fall"] as const;
const ERA_ORDER = ["Pre-2000s", "2000s", "2010s", "2020s"] as const;
const LENGTH_BUCKET_ORDER = [
  "Single / Movie (1 ep)",
  "1-Cour (2–13 eps)",
  "2-Cour (14–26 eps)",
  "Long-Running (27+ eps)",
] as const;

function getEntryTotalMinutes(entry: ProfileAnimeInput): number | null {
  if (entry.averageEpisodeDuration == null || entry.averageEpisodeDuration <= 0) {
    return null;
  }
  const eps = entry.numEpisodes != null && entry.numEpisodes > 1 ? entry.numEpisodes : 1;
  return (entry.averageEpisodeDuration * eps) / 60;
}

function getEraLabel(year: number | null): string | null {
  if (year == null) {
    return null;
  }
  if (year < 2000) {
    return "Pre-2000s";
  }
  if (year < 2010) {
    return "2000s";
  }
  if (year < 2020) {
    return "2010s";
  }
  return "2020s";
}

function getLengthBucketLabel(numEpisodes: number | null): string | null {
  if (numEpisodes == null || numEpisodes <= 0) {
    return null;
  }
  if (numEpisodes === 1) {
    return "Single / Movie (1 ep)";
  }
  if (numEpisodes <= 13) {
    return "1-Cour (2–13 eps)";
  }
  if (numEpisodes <= 26) {
    return "2-Cour (14–26 eps)";
  }
  return "Long-Running (27+ eps)";
}

function addEntryToBucket(map: Map<string, BucketAccumulator>, key: string, entryId: string): void {
  let acc = map.get(key);
  if (!acc) {
    acc = { wins: 0, losses: 0, entryIds: new Set<string>() };
    map.set(key, acc);
  }
  acc.entryIds.add(entryId);
}

function recordBucketOutcome(
  map: Map<string, BucketAccumulator>,
  key: string,
  outcome: "win" | "loss"
): void {
  let acc = map.get(key);
  if (!acc) {
    acc = { wins: 0, losses: 0, entryIds: new Set<string>() };
    map.set(key, acc);
  }
  if (outcome === "win") {
    acc.wins += 1;
  } else {
    acc.losses += 1;
  }
}

function finalizeBuckets(
  map: Map<string, BucketAccumulator>,
  totalWinsDenominator: number,
  fixedOrder?: readonly string[]
): CategoryStat[] {
  const denom = Math.max(1, totalWinsDenominator);
  const rows: CategoryStat[] = [];

  const keys = fixedOrder ? fixedOrder.filter((k) => map.has(k)) : Array.from(map.keys());
  for (const key of keys) {
    const acc = map.get(key)!;
    const totalAppearances = acc.wins + acc.losses;
    const winRate = totalAppearances === 0 ? 0 : Math.round((acc.wins / totalAppearances) * 100);
    const pickShare = totalWinsDenominator === 0 ? 0 : Math.round((acc.wins / denom) * 100);
    rows.push({
      key,
      wins: acc.wins,
      losses: acc.losses,
      totalAppearances,
      winRate,
      pickShare,
      entryCount: acc.entryIds.size,
    });
  }

  if (!fixedOrder) {
    rows.sort((a, b) => {
      if (b.wins !== a.wins) return b.wins - a.wins;
      if (b.winRate !== a.winRate) return b.winRate - a.winRate;
      if (b.entryCount !== a.entryCount) return b.entryCount - a.entryCount;
      return a.key.localeCompare(b.key);
    });
  }

  return rows;
}

function deriveTastePersona(params: {
  totalComparisons: number;
  contrarianPercent: number;
  topGenre: CategoryStat | undefined;
  topMediaType: CategoryStat | undefined;
  topSource: CategoryStat | undefined;
  topEra: CategoryStat | undefined;
}): TastePersona {
  if (params.totalComparisons < 5) {
    return {
      title: "Fresh Challenger",
      tagline: "Make a few more pairwise picks to unlock your full taste persona.",
      accent: "cyan",
    };
  }

  if (params.contrarianPercent >= 42) {
    return {
      title: "Fearless Hot-Take Maverick",
      tagline: `You defy MAL consensus ${params.contrarianPercent}% of the time and trust your own taste.`,
      accent: "rose",
    };
  }

  if (params.topMediaType?.key === "movie" && params.topMediaType.pickShare >= 25) {
    return {
      title: "Silver Screen Connoisseur",
      tagline: "Feature films carry heavyweight prestige across your head-to-head matchups.",
      accent: "amber",
    };
  }

  if (params.topSource?.key === "original" && params.topSource.pickShare >= 25) {
    return {
      title: "Original Story Pioneer",
      tagline: "You consistently champion anime-original visions over adaptations.",
      accent: "fuchsia",
    };
  }

  if (
    params.topEra &&
    (params.topEra.key === "Pre-2000s" || params.topEra.key === "2000s") &&
    params.topEra.winRate >= 55
  ) {
    return {
      title: "Golden-Age Archivist",
      tagline: `${params.topEra.key} classics dominate your bracket with a ${params.topEra.winRate}% win rate.`,
      accent: "amber",
    };
  }

  if (params.topGenre && params.topGenre.wins > 0) {
    return {
      title: `${params.topGenre.key} Devotee`,
      tagline: `${params.topGenre.key} leads your wins (${params.topGenre.winRate}% win rate across ${params.topGenre.totalAppearances} matchups).`,
      accent: "emerald",
    };
  }

  return {
    title: "Discerning Ranker",
    tagline: "Methodically charting every tier of your anime universe.",
    accent: "cyan",
  };
}

export function computeProfileStats(
  entries: readonly ProfileAnimeInput[],
  comparisons: readonly ProfileComparisonInput[],
  tiers: readonly ProfileTierInput[]
): ProfileStatsSummary {
  const entryById = new Map<string, ProfileAnimeInput>(entries.map((e) => [e.id, e]));

  const cardRecord = new Map<string, { wins: number; losses: number }>();
  const yearBuckets = new Map<string, BucketAccumulator>();
  const eraBuckets = new Map<string, BucketAccumulator>();
  const seasonBuckets = new Map<string, BucketAccumulator>();
  const mediaBuckets = new Map<string, BucketAccumulator>();
  const sourceBuckets = new Map<string, BucketAccumulator>();
  const studioBuckets = new Map<string, BucketAccumulator>();
  const genreBuckets = new Map<string, BucketAccumulator>();
  const lengthBuckets = new Map<string, BucketAccumulator>();

  let totalLibraryMinutes = 0;

  for (const entry of entries) {
    const mins = getEntryTotalMinutes(entry);
    if (mins != null) {
      totalLibraryMinutes += mins;
    }

    if (entry.seasonYear != null) {
      addEntryToBucket(yearBuckets, String(entry.seasonYear), entry.id);
    }
    const era = getEraLabel(entry.seasonYear);
    if (era) {
      addEntryToBucket(eraBuckets, era, entry.id);
    }
    if (entry.season) {
      addEntryToBucket(seasonBuckets, entry.season, entry.id);
    }
    if (entry.mediaType) {
      addEntryToBucket(mediaBuckets, entry.mediaType.toLowerCase(), entry.id);
    }
    if (entry.source) {
      addEntryToBucket(sourceBuckets, entry.source.toLowerCase(), entry.id);
    }
    for (const studio of entry.studios) {
      addEntryToBucket(studioBuckets, studio, entry.id);
    }
    for (const genre of entry.genres) {
      addEntryToBucket(genreBuckets, genre, entry.id);
    }
    const lengthLabel = getLengthBucketLabel(entry.numEpisodes);
    if (lengthLabel) {
      addEntryToBucket(lengthBuckets, lengthLabel, entry.id);
    }
  }

  let validComparisons = 0;
  let evaluatedContrarian = 0;
  let consensusWins = 0;
  let contrarianWins = 0;
  const upsets: GiantSlayerUpset[] = [];

  let winnerRuntimeSum = 0;
  let winnerRuntimeCount = 0;
  let loserRuntimeSum = 0;
  let loserRuntimeCount = 0;

  for (const comp of comparisons) {
    const winner = entryById.get(comp.winnerId);
    const loser = entryById.get(comp.loserId);
    if (!winner || !loser) {
      continue;
    }

    validComparisons += 1;

    const wRec = cardRecord.get(winner.id) ?? { wins: 0, losses: 0 };
    wRec.wins += 1;
    cardRecord.set(winner.id, wRec);

    const lRec = cardRecord.get(loser.id) ?? { wins: 0, losses: 0 };
    lRec.losses += 1;
    cardRecord.set(loser.id, lRec);

    const recordAttributes = (entry: ProfileAnimeInput, outcome: "win" | "loss") => {
      if (entry.seasonYear != null) {
        recordBucketOutcome(yearBuckets, String(entry.seasonYear), outcome);
      }
      const era = getEraLabel(entry.seasonYear);
      if (era) {
        recordBucketOutcome(eraBuckets, era, outcome);
      }
      if (entry.season) {
        recordBucketOutcome(seasonBuckets, entry.season, outcome);
      }
      if (entry.mediaType) {
        recordBucketOutcome(mediaBuckets, entry.mediaType.toLowerCase(), outcome);
      }
      if (entry.source) {
        recordBucketOutcome(sourceBuckets, entry.source.toLowerCase(), outcome);
      }
      for (const studio of entry.studios) {
        recordBucketOutcome(studioBuckets, studio, outcome);
      }
      for (const genre of entry.genres) {
        recordBucketOutcome(genreBuckets, genre, outcome);
      }
      const lengthLabel = getLengthBucketLabel(entry.numEpisodes);
      if (lengthLabel) {
        recordBucketOutcome(lengthBuckets, lengthLabel, outcome);
      }
    };

    recordAttributes(winner, "win");
    recordAttributes(loser, "loss");

    const wMins = getEntryTotalMinutes(winner);
    if (wMins != null) {
      winnerRuntimeSum += wMins;
      winnerRuntimeCount += 1;
    }
    const lMins = getEntryTotalMinutes(loser);
    if (lMins != null) {
      loserRuntimeSum += lMins;
      loserRuntimeCount += 1;
    }

    if (winner.meanScore != null && loser.meanScore != null && winner.meanScore !== loser.meanScore) {
      evaluatedContrarian += 1;
      if (winner.meanScore > loser.meanScore) {
        consensusWins += 1;
      } else {
        contrarianWins += 1;
        upsets.push({
          winner,
          loser,
          winnerMeanScore: winner.meanScore,
          loserMeanScore: loser.meanScore,
          upsetMargin: Number((loser.meanScore - winner.meanScore).toFixed(2)),
        });
      }
    }
  }

  let totalComparedMinutes = 0;
  const allCardStats: TopChosenCardStat[] = [];
  for (const [id, rec] of cardRecord.entries()) {
    const anime = entryById.get(id)!;
    const mins = getEntryTotalMinutes(anime);
    if (mins != null) {
      totalComparedMinutes += mins;
    }
    const total = rec.wins + rec.losses;
    allCardStats.push({
      anime,
      wins: rec.wins,
      losses: rec.losses,
      comparisons: total,
      winRate: total === 0 ? 0 : Math.round((rec.wins / total) * 100),
    });
  }

  allCardStats.sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    if (b.winRate !== a.winRate) return b.winRate - a.winRate;
    if (b.anime.malScore !== a.anime.malScore) return b.anime.malScore - a.anime.malScore;
    return a.anime.titleEn.localeCompare(b.anime.titleEn);
  });

  const topChosenCards = allCardStats.filter((c) => c.wins > 0).slice(0, 10);
  const undefeatedCards = allCardStats
    .filter((c) => c.wins >= 2 && c.losses === 0)
    .slice(0, 6);

  upsets.sort((a, b) => b.upsetMargin - a.upsetMargin);
  const biggestUpsets = upsets.slice(0, 5);

  const consensusPercent =
    evaluatedContrarian === 0 ? 0 : Math.round((consensusWins / evaluatedContrarian) * 100);
  const contrarianPercent = evaluatedContrarian === 0 ? 0 : 100 - consensusPercent;

  const topYears = finalizeBuckets(yearBuckets, validComparisons)
    .filter((b) => b.totalAppearances > 0 || validComparisons === 0)
    .slice(0, 8);
  const eraBreakdown = finalizeBuckets(eraBuckets, validComparisons, ERA_ORDER);
  const seasonAffinity = finalizeBuckets(seasonBuckets, validComparisons, SEASON_ORDER);
  const mediaTypeStats = finalizeBuckets(mediaBuckets, validComparisons);
  const sourceStats = finalizeBuckets(sourceBuckets, validComparisons).slice(0, 8);
  const topStudios = finalizeBuckets(studioBuckets, validComparisons)
    .filter((b) => b.totalAppearances > 0 || validComparisons === 0)
    .slice(0, 10);
  const topGenres = finalizeBuckets(genreBuckets, validComparisons)
    .filter((b) => b.totalAppearances > 0 || validComparisons === 0)
    .slice(0, 12);
  const lengthBucketStats = finalizeBuckets(lengthBuckets, validComparisons, LENGTH_BUCKET_ORDER);

  const avgWinnerRuntimeMinutes =
    winnerRuntimeCount > 0 ? Math.round(winnerRuntimeSum / winnerRuntimeCount) : null;
  const avgLoserRuntimeMinutes =
    loserRuntimeCount > 0 ? Math.round(loserRuntimeSum / loserRuntimeCount) : null;
  const runtimeDiffMinutes =
    avgWinnerRuntimeMinutes != null && avgLoserRuntimeMinutes != null
      ? avgWinnerRuntimeMinutes - avgLoserRuntimeMinutes
      : null;

  const tierSummaries: ProfileTierStat[] = tiers
    .map((tier) => ({
      ...tier,
      comparedEntryPercent:
        tier.itemCount === 0 ? 0 : Math.round((tier.comparedEntryCount / tier.itemCount) * 100),
      pairsPercent:
        tier.totalPairs === 0 ? 100 : Math.round((tier.completedPairs / tier.totalPairs) * 100),
    }))
    .sort((a, b) => b.score - a.score);

  const totalPossiblePairs = tierSummaries.reduce((sum, t) => sum + t.totalPairs, 0);
  const totalTierCompleted = tierSummaries.reduce((sum, t) => sum + t.completedPairs, 0);
  const overallCompletionPercent =
    totalPossiblePairs === 0 ? 0 : Math.round((totalTierCompleted / totalPossiblePairs) * 100);

  const uniqueComparedEntries = cardRecord.size;
  const uniqueComparedPercent =
    entries.length === 0 ? 0 : Math.round((uniqueComparedEntries / entries.length) * 100);

  const bestEraByWinRate = [...eraBreakdown]
    .filter((e) => e.totalAppearances >= 2)
    .sort((a, b) => b.winRate - a.winRate || b.wins - a.wins)[0];

  const persona = deriveTastePersona({
    totalComparisons: validComparisons,
    contrarianPercent,
    topGenre: topGenres[0],
    topMediaType: mediaTypeStats[0],
    topSource: sourceStats[0],
    topEra: bestEraByWinRate,
  });

  return {
    totalEntries: entries.length,
    uniqueComparedEntries,
    uniqueComparedPercent,
    totalComparisons: validComparisons,
    totalPossiblePairs,
    overallCompletionPercent,
    totalLibraryHours: Math.round(totalLibraryMinutes / 60),
    totalComparedHours: Math.round(totalComparedMinutes / 60),
    persona,
    topChosenCards,
    undefeatedCards,
    contrarian: {
      evaluatedComparisons: evaluatedContrarian,
      consensusWins,
      contrarianWins,
      consensusPercent,
      contrarianPercent,
      biggestUpsets,
    },
    topYears,
    eraBreakdown,
    seasonAffinity,
    mediaTypeStats,
    sourceStats,
    topStudios,
    topGenres,
    lengthProfile: {
      buckets: lengthBucketStats,
      avgWinnerRuntimeMinutes,
      avgLoserRuntimeMinutes,
      runtimeDiffMinutes,
    },
    tierSummaries,
  };
}
