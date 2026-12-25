import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  collectionFindFirstMock,
  collectionItemCountMock,
  collectionItemFindManyMock,
  animeEntryFindManyMock,
  queryRawMock,
  getSessionUserIdMock,
} = vi.hoisted(() => ({
  collectionFindFirstMock: vi.fn(),
  collectionItemCountMock: vi.fn(),
  collectionItemFindManyMock: vi.fn(),
  animeEntryFindManyMock: vi.fn(),
  queryRawMock: vi.fn(),
  getSessionUserIdMock: vi.fn(),
}));

vi.mock("@/server/db", () => ({
  db: {
    collection: {
      findFirst: collectionFindFirstMock,
    },
    collectionItem: {
      count: collectionItemCountMock,
      findMany: collectionItemFindManyMock,
    },
    animeEntry: {
      findMany: animeEntryFindManyMock,
    },
    $queryRaw: queryRawMock,
  },
}));

vi.mock("@/server/auth", () => ({
  getSessionUserId: getSessionUserIdMock,
}));

import { GET as getCollectionItemsRoute } from "@/app/api/collections/[id]/items/route";
import { getCollectionRankedItemsSlice, getCollectionRankedPage } from "./service";

function makeDbCollectionItem(rank: number) {
  const animeId = `anime-${rank}`;
  return {
    id: `col-item-${rank}`,
    animeEntryId: animeId,
    rankScore: 100 - rank,
    rankPosition: rank,
    wins: 5,
    losses: 1,
    comparisonCount: 6,
    animeEntry: {
      id: animeId,
      malAnimeId: 1000 + rank,
      titleMain: `Anime ${rank}`,
      titleEn: `Anime ${rank}`,
      titleJa: `アニメ ${rank}`,
      posterUrl: null,
      season: "spring",
      seasonYear: 2024,
      studiosJson: ["Madhouse"],
      genresJson: ["Action"],
      malScore: 8,
      meanScore: 8.1,
      numEpisodes: 12,
      averageEpisodeDuration: 1440,
      mediaType: "tv",
      source: "manga",
      rating: "pg_13",
      relationSummary: null,
    },
  };
}

describe("collection ranking server-side Top 5 / Bottom 5 (+20) pagination", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryRawMock.mockResolvedValue([]);
    animeEntryFindManyMock.mockResolvedValue([]);
  });

  it("fetches only Top 5 and Bottom 5 on initial SSR when totalItems > 10", async () => {
    const allItems = Array.from({ length: 32 }, (_, idx) => makeDbCollectionItem(idx + 1));

    collectionFindFirstMock.mockResolvedValue({
      id: "col-1",
      name: "Rated 8",
      description: null,
      filtersJson: { scores: [8] },
      sortingSession: {
        totalPairs: 496,
        completedPairs: 10,
        isCompleted: false,
      },
    });
    collectionItemCountMock.mockResolvedValueOnce(32).mockResolvedValueOnce(12);
    collectionItemFindManyMock.mockImplementation(
      async (args: { skip?: number; take?: number }) => {
        const start = args.skip ?? 0;
        const end = args.take !== undefined ? start + args.take : allItems.length;
        return allItems.slice(start, end);
      }
    );

    const page = await getCollectionRankedPage("user-1", "col-1");

    expect(page.totalItems).toBe(32);
    expect(page.topItems).toHaveLength(5);
    expect(page.bottomItems).toHaveLength(5);
    expect(page.hiddenMiddleCount).toBe(22);
    expect(page.topItems.map((i) => i.rankPosition)).toEqual([1, 2, 3, 4, 5]);
    expect(page.bottomItems.map((i) => i.rankPosition)).toEqual([28, 29, 30, 31, 32]);

    // Verify bounded Prisma queries (Top 5 and Bottom 5 only)
    expect(collectionItemFindManyMock).toHaveBeenCalledTimes(2);
    expect(collectionItemFindManyMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ take: 5 })
    );
    expect(collectionItemFindManyMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ skip: 27, take: 5 })
    );
  });

  it("returns all items uncollapsed in a single query when totalItems <= 10", async () => {
    const allItems = Array.from({ length: 10 }, (_, idx) => makeDbCollectionItem(idx + 1));

    collectionFindFirstMock.mockResolvedValue({
      id: "col-small",
      name: "Rated 9",
      description: null,
      filtersJson: { scores: [9] },
      sortingSession: {
        totalPairs: 45,
        completedPairs: 45,
        isCompleted: true,
      },
    });
    collectionItemCountMock.mockResolvedValueOnce(10).mockResolvedValueOnce(10);
    collectionItemFindManyMock.mockResolvedValueOnce(allItems);

    const page = await getCollectionRankedPage("user-1", "col-small");

    expect(page.totalItems).toBe(10);
    expect(page.topItems).toHaveLength(10);
    expect(page.bottomItems).toHaveLength(0);
    expect(page.hiddenMiddleCount).toBe(0);
    expect(collectionItemFindManyMock).toHaveBeenCalledTimes(1);
  });

  it("loads middle slices in +20 batches starting from offset 5 via service and API route defaults", async () => {
    const allItems = Array.from({ length: 32 }, (_, idx) => makeDbCollectionItem(idx + 1));

    getSessionUserIdMock.mockResolvedValue("user-1");
    collectionFindFirstMock.mockResolvedValue({ id: "col-1" });
    collectionItemFindManyMock.mockImplementation(
      async (args: { skip?: number; take?: number }) => {
        const start = args.skip ?? 0;
        const end = args.take !== undefined ? start + args.take : allItems.length;
        return allItems.slice(start, end);
      }
    );

    // Direct route call with omitted offset/limit should default to offset=5, limit=20
    const defaultRes = await getCollectionItemsRoute(
      new Request("http://localhost:3000/api/collections/col-1/items"),
      { params: Promise.resolve({ id: "col-1" }) }
    );
    expect(defaultRes.status).toBe(200);
    const defaultBody = (await defaultRes.json()) as {
      items: Array<{ rankPosition: number | null }>;
    };
    expect(defaultBody.items).toHaveLength(20);
    expect(defaultBody.items[0]?.rankPosition).toBe(6);
    expect(defaultBody.items[19]?.rankPosition).toBe(25);
    expect(collectionItemFindManyMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ skip: 5, take: 20 })
    );

    // Second slice: offset=25, limit=2 -> ranks 26..27
    const secondSlice = await getCollectionRankedItemsSlice("user-1", "col-1", 25, 2);
    expect(secondSlice.items.map((i) => i.rankPosition)).toEqual([26, 27]);
    expect(collectionItemFindManyMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ skip: 25, take: 2 })
    );
  });

  it("passes sanitized topCount and bottomCount from computeCollectionCollapseWindow to Prisma", async () => {
    const allItems = Array.from({ length: 10 }, (_, idx) => makeDbCollectionItem(idx + 1));

    collectionFindFirstMock.mockResolvedValue({
      id: "col-sanitized",
      name: "Sanitized Window",
      description: null,
      filtersJson: { scores: [8] },
      sortingSession: {
        totalPairs: 45,
        completedPairs: 5,
        isCompleted: false,
      },
    });
    collectionItemCountMock.mockResolvedValueOnce(10).mockResolvedValueOnce(10);
    collectionItemFindManyMock.mockImplementation(
      async (args: { skip?: number; take?: number }) => {
        const start = args.skip ?? 0;
        const end = args.take !== undefined ? start + args.take : allItems.length;
        return allItems.slice(start, end);
      }
    );

    const page = await getCollectionRankedPage("user-1", "col-sanitized", 3.9, 2.8);

    expect(page.topItems.map((i) => i.rankPosition)).toEqual([1, 2, 3]);
    expect(page.bottomItems.map((i) => i.rankPosition)).toEqual([9, 10]);
    expect(page.hiddenMiddleCount).toBe(5);
    expect(collectionItemFindManyMock).toHaveBeenCalledTimes(2);
    expect(collectionItemFindManyMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ take: 3 })
    );
    expect(collectionItemFindManyMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ skip: 8, take: 2 })
    );

    vi.clearAllMocks();
    queryRawMock.mockResolvedValue([]);
    animeEntryFindManyMock.mockResolvedValue([]);
    collectionFindFirstMock.mockResolvedValue({
      id: "col-sanitized-neg",
      name: "Negative Bottom Window",
      description: null,
      filtersJson: { scores: [8] },
      sortingSession: {
        totalPairs: 45,
        completedPairs: 5,
        isCompleted: false,
      },
    });
    collectionItemCountMock.mockResolvedValueOnce(10).mockResolvedValueOnce(10);
    collectionItemFindManyMock.mockImplementation(
      async (args: { skip?: number; take?: number }) => {
        const start = args.skip ?? 0;
        const end = args.take !== undefined ? start + args.take : allItems.length;
        return allItems.slice(start, end);
      }
    );

    const negPage = await getCollectionRankedPage("user-1", "col-sanitized-neg", 3.9, -2);

    expect(negPage.topItems.map((i) => i.rankPosition)).toEqual([1, 2, 3]);
    expect(negPage.bottomItems).toEqual([]);
    expect(negPage.hiddenMiddleCount).toBe(7);
    expect(collectionItemFindManyMock).toHaveBeenCalledTimes(2);
    expect(collectionItemFindManyMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ take: 3 })
    );
    expect(collectionItemFindManyMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ skip: 10, take: 0 })
    );
  });
});
