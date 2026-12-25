export const COLLECTION_RANKED_TOP_COUNT = 5;
export const COLLECTION_RANKED_BOTTOM_COUNT = 5;
export const COLLECTION_RANKED_PAGE_BATCH_SIZE = 20;

export interface CollectionCollapseWindow {
  readonly isCollapsed: boolean;
  readonly topCount: number;
  readonly bottomCount: number;
  readonly bottomSkip: number;
  readonly hiddenMiddleCount: number;
}

export interface CollectionRankedSplit<T> {
  readonly isCollapsed: boolean;
  readonly topItems: T[];
  readonly bottomItems: T[];
  readonly hiddenMiddleCount: number;
}

export interface CollectionMiddlePageRequest {
  readonly offset: number;
  readonly limit: number;
  readonly remainingHiddenCount: number;
}

/**
 * Computes the server-side collapse window for a collection ranking page.
 * Collapses middle entries whenever totalItems exceeds topCount + bottomCount
 * (default: Top 5 + Bottom 5 -> collapses when totalItems > 10).
 */
export function computeCollectionCollapseWindow(
  totalItems: number,
  topCount = COLLECTION_RANKED_TOP_COUNT,
  bottomCount = COLLECTION_RANKED_BOTTOM_COUNT
): CollectionCollapseWindow {
  const safeTotal = Math.max(0, Math.floor(totalItems));
  const safeTop = Math.max(0, Math.floor(topCount));
  const safeBottom = Math.max(0, Math.floor(bottomCount));
  const isCollapsed = safeTotal > safeTop + safeBottom;

  return {
    isCollapsed,
    topCount: isCollapsed ? safeTop : safeTotal,
    bottomCount: isCollapsed ? safeBottom : 0,
    bottomSkip: isCollapsed ? Math.max(0, safeTotal - safeBottom) : 0,
    hiddenMiddleCount: isCollapsed ? Math.max(0, safeTotal - safeTop - safeBottom) : 0,
  };
}

/**
 * Splits a full ranked item list into Top N + Bottom M slices matching
 * the server-side collapse window (used after Sync / Reset refreshes).
 */
export function sliceCollectionRankedItems<T>(
  items: readonly T[],
  topCount = COLLECTION_RANKED_TOP_COUNT,
  bottomCount = COLLECTION_RANKED_BOTTOM_COUNT
): CollectionRankedSplit<T> {
  const window = computeCollectionCollapseWindow(items.length, topCount, bottomCount);
  if (!window.isCollapsed) {
    return {
      isCollapsed: false,
      topItems: [...items],
      bottomItems: [],
      hiddenMiddleCount: 0,
    };
  }

  return {
    isCollapsed: true,
    topItems: items.slice(0, window.topCount),
    bottomItems: items.slice(window.bottomSkip),
    hiddenMiddleCount: window.hiddenMiddleCount,
  };
}

/**
 * Computes the next server-paginated offset and limit (default batch size: 20)
 * for loading collapsed middle entries.
 */
export function getNextCollectionMiddlePage(
  topCount: number,
  loadedMiddleCount: number,
  hiddenMiddleCount: number,
  batchSize = COLLECTION_RANKED_PAGE_BATCH_SIZE
): CollectionMiddlePageRequest {
  const safeTop = Math.max(0, Math.floor(topCount));
  const safeLoaded = Math.max(0, Math.floor(loadedMiddleCount));
  const safeHidden = Math.max(0, Math.floor(hiddenMiddleCount));
  const safeBatch = Math.max(1, Math.floor(batchSize));

  const remainingHiddenCount = Math.max(0, safeHidden - safeLoaded);
  return {
    offset: safeTop + safeLoaded,
    limit: Math.min(safeBatch, remainingHiddenCount),
    remainingHiddenCount,
  };
}
