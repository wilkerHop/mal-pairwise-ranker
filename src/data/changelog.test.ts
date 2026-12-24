import { describe, expect, it } from "vitest";
import {
  APP_CHANGELOG,
  CHANGELOG_EXPAND_STEP,
  CHANGELOG_INITIAL_VISIBLE,
  computeChangelogSlice,
  getNextExpandedCount,
} from "./changelog";

describe("changelog helpers", () => {
  it("collapses to only the latest release by default", () => {
    const slice = computeChangelogSlice(APP_CHANGELOG, CHANGELOG_INITIAL_VISIBLE);

    expect(slice.visibleCount).toBe(1);
    expect(slice.visibleItems).toHaveLength(1);
    expect(slice.visibleItems[0]?.version).toBe(APP_CHANGELOG[0]?.version);
    expect(slice.remainingCount).toBe(APP_CHANGELOG.length - 1);
    expect(slice.canExpand).toBe(true);
    expect(slice.canCollapse).toBe(false);
  });

  it("expands in batches of 5 and clamps cleanly when expanding all", () => {
    const twelveReleases = Array.from({ length: 12 }, (_, idx) => ({
      version: `v0.${12 - idx}.0`,
    }));

    const initial = computeChangelogSlice(twelveReleases, 1);
    expect(initial.visibleCount).toBe(1);
    expect(initial.remainingCount).toBe(11);
    expect(initial.nextExpandCount).toBe(CHANGELOG_EXPAND_STEP);
    expect(initial.canExpand).toBe(true);
    expect(initial.canCollapse).toBe(false);

    const afterFirstNext5 = computeChangelogSlice(
      twelveReleases,
      getNextExpandedCount(initial.visibleCount, twelveReleases.length)
    );
    expect(afterFirstNext5.visibleCount).toBe(6);
    expect(afterFirstNext5.remainingCount).toBe(6);
    expect(afterFirstNext5.nextExpandCount).toBe(5);
    expect(afterFirstNext5.canExpand).toBe(true);
    expect(afterFirstNext5.canCollapse).toBe(true);

    const afterSecondNext5 = computeChangelogSlice(
      twelveReleases,
      getNextExpandedCount(afterFirstNext5.visibleCount, twelveReleases.length)
    );
    expect(afterSecondNext5.visibleCount).toBe(11);
    expect(afterSecondNext5.remainingCount).toBe(1);
    expect(afterSecondNext5.nextExpandCount).toBe(1);
    expect(afterSecondNext5.canExpand).toBe(true);

    const afterFinalExpand = computeChangelogSlice(
      twelveReleases,
      getNextExpandedCount(afterSecondNext5.visibleCount, twelveReleases.length)
    );
    expect(afterFinalExpand.visibleCount).toBe(12);
    expect(afterFinalExpand.remainingCount).toBe(0);
    expect(afterFinalExpand.canExpand).toBe(false);
    expect(afterFinalExpand.canCollapse).toBe(true);
  });

  it("supports expanding all at once and collapsing back to the latest release", () => {
    const expandedAll = computeChangelogSlice(APP_CHANGELOG, APP_CHANGELOG.length);
    expect(expandedAll.visibleCount).toBe(APP_CHANGELOG.length);
    expect(expandedAll.canExpand).toBe(false);
    expect(expandedAll.canCollapse).toBe(true);

    const collapsed = computeChangelogSlice(APP_CHANGELOG, CHANGELOG_INITIAL_VISIBLE);
    expect(collapsed.visibleCount).toBe(1);
    expect(collapsed.canExpand).toBe(true);
    expect(collapsed.canCollapse).toBe(false);
  });
});
