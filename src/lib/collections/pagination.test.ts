import { describe, expect, it } from "vitest";
import {
  COLLECTION_RANKED_BOTTOM_COUNT,
  COLLECTION_RANKED_PAGE_BATCH_SIZE,
  COLLECTION_RANKED_TOP_COUNT,
  computeCollectionCollapseWindow,
  getNextCollectionMiddlePage,
  sliceCollectionRankedItems,
} from "./pagination";

describe("collection ranking collapse and pagination config", () => {
  it("uses Top 5, Bottom 5, and +20 batch size as defaults", () => {
    expect(COLLECTION_RANKED_TOP_COUNT).toBe(5);
    expect(COLLECTION_RANKED_BOTTOM_COUNT).toBe(5);
    expect(COLLECTION_RANKED_PAGE_BATCH_SIZE).toBe(20);
  });

  it("does not collapse collections with 0 to 10 items", () => {
    for (const total of [0, 1, 5, 9, 10]) {
      const window = computeCollectionCollapseWindow(total);
      expect(window).toEqual({
        isCollapsed: false,
        topCount: total,
        bottomCount: 0,
        bottomSkip: 0,
        hiddenMiddleCount: 0,
      });
    }
  });

  it("collapses middle entries whenever totalItems exceeds 10 (Top 5 + Bottom 5)", () => {
    expect(computeCollectionCollapseWindow(11)).toEqual({
      isCollapsed: true,
      topCount: 5,
      bottomCount: 5,
      bottomSkip: 6,
      hiddenMiddleCount: 1,
    });

    expect(computeCollectionCollapseWindow(32)).toEqual({
      isCollapsed: true,
      topCount: 5,
      bottomCount: 5,
      bottomSkip: 27,
      hiddenMiddleCount: 22,
    });
  });

  it("slices full item arrays consistently for <= 10 and > 10 entries", () => {
    const tenItems = Array.from({ length: 10 }, (_, idx) => idx + 1);
    expect(sliceCollectionRankedItems(tenItems)).toEqual({
      isCollapsed: false,
      topItems: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      bottomItems: [],
      hiddenMiddleCount: 0,
    });

    const elevenItems = Array.from({ length: 11 }, (_, idx) => idx + 1);
    expect(sliceCollectionRankedItems(elevenItems)).toEqual({
      isCollapsed: true,
      topItems: [1, 2, 3, 4, 5],
      bottomItems: [7, 8, 9, 10, 11],
      hiddenMiddleCount: 1,
    });

    const thirtyTwoItems = Array.from({ length: 32 }, (_, idx) => idx + 1);
    expect(sliceCollectionRankedItems(thirtyTwoItems)).toEqual({
      isCollapsed: true,
      topItems: [1, 2, 3, 4, 5],
      bottomItems: [28, 29, 30, 31, 32],
      hiddenMiddleCount: 22,
    });
  });

  it("paginates collapsed middle entries in +20 batches with zero gaps or duplicates", () => {
    const fullList = Array.from({ length: 32 }, (_, idx) => idx + 1);
    const { topItems, bottomItems, hiddenMiddleCount } = sliceCollectionRankedItems(fullList);

    expect(topItems).toEqual([1, 2, 3, 4, 5]);
    expect(bottomItems).toEqual([28, 29, 30, 31, 32]);
    expect(hiddenMiddleCount).toBe(22);

    // First batch: offset 5, limit 20 -> items 6..25
    const page1 = getNextCollectionMiddlePage(topItems.length, 0, hiddenMiddleCount);
    expect(page1).toEqual({ offset: 5, limit: 20, remainingHiddenCount: 22 });
    const batch1 = fullList.slice(page1.offset, page1.offset + page1.limit);
    expect(batch1).toHaveLength(20);
    expect(batch1[0]).toBe(6);
    expect(batch1[batch1.length - 1]).toBe(25);

    // Second batch: offset 25, limit 2 -> items 26..27
    const page2 = getNextCollectionMiddlePage(topItems.length, batch1.length, hiddenMiddleCount);
    expect(page2).toEqual({ offset: 25, limit: 2, remainingHiddenCount: 2 });
    const batch2 = fullList.slice(page2.offset, page2.offset + page2.limit);
    expect(batch2).toEqual([26, 27]);

    // Exhausted: limit 0
    const page3 = getNextCollectionMiddlePage(
      topItems.length,
      batch1.length + batch2.length,
      hiddenMiddleCount
    );
    expect(page3).toEqual({ offset: 27, limit: 0, remainingHiddenCount: 0 });

    // Reconstructed list matches the full ranked order exactly
    expect([...topItems, ...batch1, ...batch2, ...bottomItems]).toEqual(fullList);
  });
});
