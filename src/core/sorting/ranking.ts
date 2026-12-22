import type { ComparisonRecord, RankedItem } from "./types";

interface MutableStats {
  itemId: string;
  wins: number;
  losses: number;
  defeatedOpponents: string[];
  lostToOpponents: string[];
}

const STRENGTH_ITERATIONS = 25;
const PRIOR_WEIGHT = 1.0;
const BASE_MATCH_WEIGHT = 0.2;
const OPPONENT_STRENGTH_MULTIPLIER = 1.6;

function roundToTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Computes global iterative opponent-strength rankings across ALL entries from the full
 * comparison history.
 *
 * - Beating a stronger opponent awards significantly more credit than beating a weaker one.
 * - Losing to a weaker opponent incurs a larger penalty than losing to a stronger one.
 * - Because strengths are solved iteratively across the entire graph on every choice,
 *   every entry's score updates automatically whenever its opponents gain or lose strength.
 */
export function computeRankings(
  itemIds: readonly string[],
  history: readonly ComparisonRecord[]
): RankedItem[] {
  const uniqueIds = Array.from(new Set(itemIds));
  if (uniqueIds.length === 0) {
    return [];
  }

  const statsMap = new Map<string, MutableStats>();
  const headToHeadWins = new Map<string, Map<string, number>>();

  for (const id of uniqueIds) {
    statsMap.set(id, {
      itemId: id,
      wins: 0,
      losses: 0,
      defeatedOpponents: [],
      lostToOpponents: [],
    });
    headToHeadWins.set(id, new Map<string, number>());
  }

  for (const record of history) {
    const winnerStats = statsMap.get(record.winnerId);
    const loserStats = statsMap.get(record.loserId);
    if (!winnerStats || !loserStats) {
      continue;
    }
    winnerStats.wins += 1;
    winnerStats.defeatedOpponents.push(record.loserId);
    loserStats.losses += 1;
    loserStats.lostToOpponents.push(record.winnerId);

    const winnerMap = headToHeadWins.get(record.winnerId)!;
    winnerMap.set(record.loserId, (winnerMap.get(record.loserId) ?? 0) + 1);
  }

  // Iterative global strength propagation (bounded in (0, 1), neutral prior = 0.5)
  let strength = new Map<string, number>();
  for (const id of uniqueIds) {
    strength.set(id, 0.5);
  }

  for (let iter = 0; iter < STRENGTH_ITERATIONS; iter += 1) {
    const nextStrength = new Map<string, number>();
    for (const id of uniqueIds) {
      const entry = statsMap.get(id)!;
      if (entry.wins === 0 && entry.losses === 0) {
        nextStrength.set(id, 0.5);
        continue;
      }

      let winCredit = 0;
      for (const oppId of entry.defeatedOpponents) {
        const oppStrength = strength.get(oppId) ?? 0.5;
        winCredit += BASE_MATCH_WEIGHT + OPPONENT_STRENGTH_MULTIPLIER * oppStrength;
      }

      let lossPenalty = 0;
      for (const oppId of entry.lostToOpponents) {
        const oppStrength = strength.get(oppId) ?? 0.5;
        lossPenalty += BASE_MATCH_WEIGHT + OPPONENT_STRENGTH_MULTIPLIER * (1 - oppStrength);
      }

      const updated = (PRIOR_WEIGHT + winCredit) / (2 * PRIOR_WEIGHT + winCredit + lossPenalty);
      nextStrength.set(id, updated);
    }
    strength = nextStrength;
  }

  const preliminary = uniqueIds.map((id) => {
    const entry = statsMap.get(id)!;
    const comparisonCount = entry.wins + entry.losses;
    const winRate = comparisonCount > 0 ? entry.wins / comparisonCount : 0;
    const sonnebornBerger = entry.defeatedOpponents.reduce((sum, oppId) => {
      const oppStats = statsMap.get(oppId);
      return sum + (oppStats ? oppStats.wins : 0);
    }, 0);
    const effectiveStrength = strength.get(id) ?? 0.5;
    const rankScore = comparisonCount > 0 ? roundToTwo(effectiveStrength * 1000) : 0;

    return {
      itemId: id,
      wins: entry.wins,
      losses: entry.losses,
      comparisonCount,
      winRate,
      sonnebornBerger,
      effectiveStrength,
      rankScore,
    };
  });

  // Group entries with identical rounded strength to apply direct head-to-head mini-league tiebreak
  const groups = new Map<string, typeof preliminary>();
  for (const item of preliminary) {
    const key = item.effectiveStrength.toFixed(6);
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }

  const sortedGroupKeys = Array.from(groups.keys()).sort((a, b) => Number(b) - Number(a));
  const ordered: typeof preliminary = [];

  for (const key of sortedGroupKeys) {
    const group = groups.get(key)!;
    if (group.length === 1) {
      ordered.push(group[0]!);
      continue;
    }

    const peerIds = new Set(group.map((g) => g.itemId));
    const miniLeagueWins = new Map<string, number>();

    for (const member of group) {
      const memberWinsMap = headToHeadWins.get(member.itemId)!;
      let winsWithinGroup = 0;
      for (const [oppId, count] of memberWinsMap.entries()) {
        if (peerIds.has(oppId)) {
          winsWithinGroup += count;
        }
      }
      miniLeagueWins.set(member.itemId, winsWithinGroup);
    }

    const sortedGroup = [...group].sort((a, b) => {
      const miniDiff = (miniLeagueWins.get(b.itemId) ?? 0) - (miniLeagueWins.get(a.itemId) ?? 0);
      if (miniDiff !== 0) {
        return miniDiff;
      }
      const winDiff = b.wins - a.wins;
      if (winDiff !== 0) {
        return winDiff;
      }
      const sbDiff = b.sonnebornBerger - a.sonnebornBerger;
      if (sbDiff !== 0) {
        return sbDiff;
      }
      const lossDiff = a.losses - b.losses;
      if (lossDiff !== 0) {
        return lossDiff;
      }
      return a.itemId.localeCompare(b.itemId);
    });

    ordered.push(...sortedGroup);
  }

  return ordered.map((item, index) => ({
    itemId: item.itemId,
    rankPosition: index + 1,
    rankScore: item.rankScore,
    wins: item.wins,
    losses: item.losses,
    comparisonCount: item.comparisonCount,
    winRate: roundToTwo(item.winRate * 100) / 100,
    sonnebornBerger: item.sonnebornBerger,
  }));
}
