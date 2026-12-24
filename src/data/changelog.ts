export type ChangelogChangeType = "added" | "improved" | "fixed" | "security";

export interface ChangelogChangeItem {
  readonly type: ChangelogChangeType;
  readonly text: string;
}

export interface ChangelogRelease {
  readonly version: string;
  readonly date: string;
  readonly title: string;
  readonly summary: string;
  readonly changes: readonly ChangelogChangeItem[];
}

export const CHANGELOG_INITIAL_VISIBLE = 1;
export const CHANGELOG_EXPAND_STEP = 5;

export interface ChangelogSliceState<T> {
  readonly visibleItems: readonly T[];
  readonly visibleCount: number;
  readonly totalCount: number;
  readonly remainingCount: number;
  readonly nextExpandCount: number;
  readonly canExpand: boolean;
  readonly canCollapse: boolean;
}

export function computeChangelogSlice<T>(
  releases: readonly T[],
  requestedVisibleCount: number,
  initialVisible: number = CHANGELOG_INITIAL_VISIBLE,
  stepSize: number = CHANGELOG_EXPAND_STEP
): ChangelogSliceState<T> {
  const totalCount = releases.length;
  const minVisible = Math.min(Math.max(1, initialVisible), totalCount);
  const visibleCount = Math.min(Math.max(requestedVisibleCount, minVisible), totalCount);
  const remainingCount = Math.max(0, totalCount - visibleCount);
  const nextExpandCount = Math.min(Math.max(1, stepSize), remainingCount);

  return {
    visibleItems: releases.slice(0, visibleCount),
    visibleCount,
    totalCount,
    remainingCount,
    nextExpandCount,
    canExpand: remainingCount > 0,
    canCollapse: visibleCount > minVisible,
  };
}

export function getNextExpandedCount(
  currentVisible: number,
  totalCount: number,
  stepSize: number = CHANGELOG_EXPAND_STEP
): number {
  return Math.min(totalCount, Math.max(1, currentVisible) + Math.max(1, stepSize));
}

export const APP_CHANGELOG: readonly ChangelogRelease[] = [
  {
    version: "v0.2.1",
    date: "2026-12-23",
    title: "About Page, Fast OAuth Sync & Preview Dev Mode",
    summary:
      "Added the technical About page with algorithm docs and versioned changelog, sped up MAL sign-in sync, and added preview-only developer mode switching.",
    changes: [
      {
        type: "added",
        text: "Added the Neo-Brutalist About page (/about) with feature showcase, algorithm breakdowns, external credits, and expandable app changelog.",
      },
      {
        type: "added",
        text: "Added preview-only developer mode switch for allowlisted MAL users on preview deployments.",
      },
      {
        type: "fixed",
        text: "Avoided blocking the MAL OAuth callback on a full list sync and batched anime entry database updates for faster sign-in.",
      },
      {
        type: "improved",
        text: "Expanded GitHub Actions CI and security pipelines to run automatically on develop pushes and pull requests.",
      },
    ],
  },
  {
    version: "v0.2.0",
    date: "2026-12-23",
    title: "Manga Zine Redesign, Dark Mode, Relations & Caching",
    summary:
      "Complete Neo-Brutalist Manga Zine UI/UX overhaul with Dark Mode, live MAL franchise relation captions, and server-side query caching.",
    changes: [
      {
        type: "added",
        text: "Redesigned the full application in a Neo-Brutalist Manga Zine theme with a mobile-first 100dvh comparison arena and 4-way swipe gestures.",
      },
      {
        type: "added",
        text: "Added an always-available high-contrast Dark Mode toggle with zero-flash persistence across desktop and mobile.",
      },
      {
        type: "added",
        text: "Synced MAL related_anime graphs and displayed concise franchise relation descriptions on anime cards (e.g., 2nd/3rd entry, Prequel, Side story).",
      },
      {
        type: "improved",
        text: "Added tag-based server caching for heavy leaderboard, collection, and profile database payloads.",
      },
      {
        type: "fixed",
        text: "Kept the desktop card Details button strictly inside floating card bounds and refined commitlint validation for squash PR titles.",
      },
    ],
  },
  {
    version: "v0.1.0",
    date: "2026-12-22",
    title: "Endless Mode, Decimal Rankings, Constellation & Analytics",
    summary:
      "First full-featured release introducing Endless Mode, Global Decimal Tier Rankings, Constellation visualization, Profile Analytics, and hardened security.",
    changes: [
      {
        type: "added",
        text: "Added Endless Mode activity scheduler, Settings customization page, Kanji/Romaji script toggle, and distinct Strength-Tier card borders.",
      },
      {
        type: "added",
        text: "Added Global Tier Rankings with continuous 3-decimal scores (N.000–N.999 and 10.000–100.000) plus inline matchup editing and undo.",
      },
      {
        type: "added",
        text: "Added Profile Analytics & Taste Stats (Taste Persona, Giant Slayer upsets, studio/genre/era/runtime breakdowns) and global Exclude Hentai (Rx) filter.",
      },
      {
        type: "added",
        text: "Added Interactive Constellation Graph, metadata similarity pair scheduling, MAL mean scores, poster preloading, and skip/edit comparison controls.",
      },
      {
        type: "security",
        text: "Hardened HTTP security headers, added health endpoint, and launched a 4-source CI security pipeline (CodeQL, npm audit, OSV-Scanner, Trivy).",
      },
      {
        type: "fixed",
        text: "Rounded Constellation SVG coordinates to prevent React hydration mismatches.",
      },
    ],
  },
  {
    version: "poc-rating",
    date: "2026-12-22",
    title: "Initial Pairwise Ranker Proof of Concept",
    summary:
      "Foundation release with the pure TypeScript pairwise sorting engine, MAL API v2 OAuth2 PKCE login, dynamic filtered collections, and comparison arena.",
    changes: [
      {
        type: "added",
        text: "Implemented the pure TypeScript exhaustive pairwise sorting engine (Mulberry32 seeded shuffle, lossless undo, tournament tiebreaking, Zod state serialization).",
      },
      {
        type: "added",
        text: "Built official MyAnimeList API v2 OAuth2 PKCE (plain) sign-in with AES-256-GCM encrypted token storage and paginated scored anime sync.",
      },
      {
        type: "added",
        text: "Built the dynamic Collection filter engine (score, studio, genre, season, year) with strictly isolated CollectionItem rankings and Rated N auto-naming.",
      },
      {
        type: "added",
        text: "Scaffolded the side-by-side pairwise comparison arena, ranked list view, Next.js App Router + Prisma + Vitest + Playwright + GitHub Actions CI.",
      },
    ],
  },
];
