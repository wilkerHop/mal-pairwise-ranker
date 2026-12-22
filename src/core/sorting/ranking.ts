import type { ComparisonRecord, RankedItem } from "./types";

interface MutableStats {
  itemId: string;
  wins: number;
  losses: number;
  defeatedOpponents: string[];
}

function roundToTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

function computeRankScore(
  wins: number,
  comparisonCount: number,
  sonnebornBerger: number,
  maxPossibleOpponents: number
): number {
  if (comparisonCount === 0 || maxPossibleOpponents <= 0) {
    return 0;
  }
  const winRatio = wins / comparisonCount;
  const maxPossibleSb = maxPossibleOpponents * maxPossibleOpponents;
  const sbNormalized = maxPossibleSb > 0 ? Math.min(1, sonnebornBerger / maxPossibleSb) : 0;
  // Weighted 0..1000 score: 85% direct win ratio + 15% strength of defeated opponents
  return roundToTwo(winRatio * 850 + sbNormalized * 150);
}

export function computeRankings(
  itemIds: readonly string[],
  history: readonly ComparisonRecord[]
): RankedItem[] {
  const uniqueIds = Array.from(new Set(itemIds));
  if (uniqueIds.length === 0) {
    return [];
  }

  const statsMap = new Map<string, MutableStats>();
  for (const id of uniqueIds) {
    statsMap.set(id, {
      itemId: id,
      wins: 0,
      losses: 0,
      defeatedOpponents: [],
    });
  }

  // Track head-to-head wins: winnerId -> Set of defeated loserIds
  const headToHeadWins = new Map<string, Map<string, number>>();
  for (const id of uniqueIds) {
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

    const winnerMap = headToHeadWins.get(record.winnerId)!;
    winnerMap.set(record.loserId, (winnerMap.get(record.loserId) ?? 0) + 1);
  }

  const maxOpponents = Math.max(0, uniqueIds.length - 1);

  const preliminary = uniqueIds.map((id) => {
    const entry = statsMap.get(id)!;
    const comparisonCount = entry.wins + entry.losses;
    const winRate = comparisonCount > 0 ? entry.wins / comparisonCount : 0;
    const sonnebornBerger = entry.defeatedOpponents.reduce((sum, oppId) => {
      const oppStats = statsMap.get(oppId);
      return sum + (oppStats ? oppStats.wins : 0);
    }, 0);
    const rankScore = computeRankScore(entry.wins, comparisonCount, sonnebornBerger, maxOpponents);

    return {
      itemId: id,
      wins: entry.wins,
      losses: entry.losses,
      comparisonCount,
      winRate,
      sonnebornBerger,
      rankScore,
    };
  });

  // Group by primary tie key (wins, rounded winRate) to apply transitive mini-league tiebreak
  const groups = new Map<string, typeof preliminary>();
  for (const item of preliminary) {
    const key = `${item.wins}|${item.winRate.toFixed(6)}`;
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }

  const sortedGroupKeys = Array.from(groups.keys()).sort((keyA, keyB) => {
    const [winsAStr = "0", rateAStr = "0"] = keyA.split("|");
    const [winsBStr = "0", rateBStr = "0"] = keyB.split("|");
    const winsDiff = Number(winsBStr) - Number(winsAStr);
    if (winsDiff !== 0) {
      return winsDiff;
    }
    return Number(rateBStr) - Number(rateAStr);
  });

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
