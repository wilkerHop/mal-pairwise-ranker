export type TutorialId = "ranking-basics" | "endless-mode" | "settings-guide";

export type TutorialViewport = "mobile" | "desktop";

export type TutorialRouteKey = "endless" | "sort" | "settings";

export interface TutorialStep {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly targetSelectors: readonly string[];
  readonly badge?: string;
  readonly tip?: string;
}

export interface TutorialDefinition {
  readonly id: TutorialId;
  readonly title: string;
  readonly shortTitle: string;
  readonly description: string;
  readonly viewportLabel: string;
  readonly triggerRoutes: readonly TutorialRouteKey[];
  readonly launchHref: string;
  readonly steps: {
    readonly desktop: readonly TutorialStep[];
    readonly mobile: readonly TutorialStep[];
  };
}

export const TUTORIAL_IDS: readonly TutorialId[] = [
  "ranking-basics",
  "endless-mode",
  "settings-guide",
] as const;

export const TUTORIAL_DEFINITIONS: readonly TutorialDefinition[] = [
  {
    id: "ranking-basics",
    title: "Pairwise Ranking Essentials",
    shortTitle: "Ranking Basics",
    description:
      "Learn how to pick winners, inspect full anime metadata in Spotlight, undo mistakes losslessly, and skip tough matchups.",
    viewportLabel: "Mobile & Desktop",
    triggerRoutes: ["sort", "endless"],
    launchHref: "/",
    steps: {
      desktop: [
        {
          id: "desktop-pick",
          title: "Pick Left or Right",
          badge: "Click or ← / →",
          body: "Click either anime card — or press the Left (←) or Right (→) arrow key — to pick your winner in each head-to-head matchup.",
          tip: "Every choice updates your collection ranking and saves automatically.",
          targetSelectors: [
            '[data-testid="card-left"]',
            '[data-testid="pairwise-arena"]',
            '[data-testid="endless-arena"]',
          ],
        },
        {
          id: "desktop-details",
          title: "Inspect Full Details",
          badge: "Spotlight Card",
          body: "Need a refresher before deciding? Click the bottom-right Details (i) button on any card to open the hovering Spotlight card with full metadata, studios, genres, and MAL franchise relations.",
          tip: "You can also pick the winner directly from inside the Spotlight view.",
          targetSelectors: [
            '[data-testid="card-left-inspect"]',
            '[data-testid="card-right-inspect"]',
            '[data-testid="card-left"]',
          ],
        },
        {
          id: "desktop-undo",
          title: "Undo Last Choice",
          badge: "Undo or Z",
          body: "Picked the wrong card? Click Undo or press the Z key anytime for a lossless undo that cleanly restores your previous matchup and rankings.",
          tip: "Works even right after finishing a collection or across lists in Endless Mode.",
          targetSelectors: [
            '[data-testid="undo-button"]',
            '[data-testid="endless-undo-button"]',
          ],
        },
        {
          id: "desktop-skip",
          title: "Skip Tough Matchup",
          badge: "Skip or S",
          body: "Torn between two favorites? Click Skip (or press S) to push the current pair to the back of the queue so you can decide later.",
          targetSelectors: [
            '[data-testid="skip-button"]',
            '[data-testid="endless-skip-button"]',
          ],
        },
      ],
      mobile: [
        {
          id: "mobile-swipe-pick",
          title: "Swipe Left or Right to Pick",
          badge: "Swipe ← / →",
          body: "Swipe left to pick the left anime, or swipe right to pick the right anime for fast one-handed ranking. Prefer tapping? Tap a card to open the hovering Spotlight card, then tap again to pick!",
          targetSelectors: [
            '[data-testid="card-left"]',
            '[data-testid="pairwise-arena"]',
            '[data-testid="endless-arena"]',
          ],
        },
        {
          id: "mobile-tap-details",
          title: "Tap a Card for Details",
          badge: "Center Spotlight",
          body: "Tap either card to enlarge it in the center Spotlight card with full studios, genres, episode count, runtime, and MAL franchise relations.",
          tip: "Tap the Spotlight card a second time to pick it as the winner.",
          targetSelectors: [
            '[data-testid="card-right"]',
            '[data-testid="card-left"]',
          ],
        },
        {
          id: "mobile-swipe-undo",
          title: "Swipe Down (or Tap Undo)",
          badge: "Swipe ↓",
          body: "Changed your mind? Swipe straight down anywhere on the arena stage — or tap Undo — to roll back your last pick losslessly.",
          targetSelectors: [
            '[data-testid="undo-button"]',
            '[data-testid="endless-undo-button"]',
          ],
        },
        {
          id: "mobile-swipe-skip",
          title: "Swipe Up (or Tap Skip)",
          badge: "Swipe ↑",
          body: "Need a breather on a close matchup? Swipe straight up or tap Skip to send this pair to the end of your queue for later.",
          targetSelectors: [
            '[data-testid="skip-button"]',
            '[data-testid="endless-skip-button"]',
          ],
        },
      ],
    },
  },
  {
    id: "endless-mode",
    title: "Endless Mode & List Filtering",
    shortTitle: "Endless Mode",
    description:
      "Understand how Endless Mode balances all unfinished lists, how to lock into a single Rated N or custom collection, and how to jump straight to rankings.",
    viewportLabel: "Mobile & Desktop",
    triggerRoutes: ["endless"],
    launchHref: "/",
    steps: {
      desktop: [
        {
          id: "endless-vs-single",
          title: "Endless Mode vs. Single-Collection Sorting",
          badge: "Auto-Rotation",
          body: "Endless Mode automatically rotates matchups across all your unfinished collections, prioritizing collections with the least activity so every tier progresses smoothly. By contrast, Single-Collection Sorting (under Lists) locks you into one specific list until every pair is exhausted.",
          targetSelectors: [
            '[data-testid="mode-endless-button"]',
            '[data-tutorial-id="endless-mode-strip"]',
          ],
        },
        {
          id: "endless-lock-filter",
          title: "Filter / Lock to a Specific List",
          badge: "Rate-Lock Strip",
          body: "Click any Rated N or custom collection pill in this strip to lock Endless Mode onto that single list. Click the locked pill again — or press Endless — to jump right back into rotating across all lists.",
          targetSelectors: [
            '[data-tutorial-id="endless-lock-pills"]',
            '[data-testid="mode-endless-button"]',
          ],
        },
        {
          id: "endless-jump-rankings",
          title: "Jump to Rankings or Collection View",
          badge: "Live Progress",
          body: "Track both the active list and your overall completion bar right here, and jump directly to the active collection's full Rankings or Constellation graph anytime without losing your place.",
          targetSelectors: [
            '[data-tutorial-id="endless-collection-links"]',
            '[data-tutorial-id="endless-mode-strip"]',
          ],
        },
      ],
      mobile: [
        {
          id: "mobile-endless-vs-single",
          title: "Endless Mode vs. Single-Collection Sorting",
          badge: "Auto-Rotation",
          body: "Endless Mode rotates across all your unfinished lists automatically, prioritizing lists with the least activity first. Single-Collection Sorting (in the Lists tab) keeps you focused on one list until 100% complete.",
          targetSelectors: [
            '[data-testid="mode-endless-button"]',
            '[data-tutorial-id="endless-mode-strip"]',
          ],
        },
        {
          id: "mobile-endless-lock-filter",
          title: "Filter / Lock to a Specific List",
          badge: "Swipe Strip",
          body: "Scroll the pill strip horizontally and tap any Rated N or custom collection to lock onto just that list. Tap it again or tap Endless to resume rotating through all lists.",
          targetSelectors: [
            '[data-tutorial-id="endless-lock-pills"]',
            '[data-testid="mode-endless-button"]',
          ],
        },
        {
          id: "mobile-endless-jump-rankings",
          title: "Jump to Rankings or Collections",
          badge: "Quick Navigation",
          body: "Use the bottom navigation bar to hop to Global Rankings, open a specific Collection under Lists, or check your Profile stats — every pick saves automatically.",
          targetSelectors: [
            '[data-testid="mobile-bottom-nav"]',
            '[data-tutorial-id="endless-mode-strip"]',
          ],
        },
      ],
    },
  },
  {
    id: "settings-guide",
    title: "Settings & Card Customization",
    shortTitle: "Settings Guide",
    description:
      "Customize comparison card fields with the live preview, switch Japanese title scripts and strength borders, toggle themes, and manage MAL sync.",
    viewportLabel: "Mobile & Desktop",
    triggerRoutes: ["settings"],
    launchHref: "/settings",
    steps: {
      desktop: [
        {
          id: "settings-card-customization",
          title: "Live Card Preview & Display Toggles",
          badge: "Card Customization",
          body: "Control every detail shown on comparison cards: toggle Native Japanese Title, Relation Description, MAL Score, Season, Media Type, Source, Episodes, Runtime, Studios, and Genres — and watch the Live Card Preview update immediately!",
          tip: "Hit Reset Defaults anytime to restore all card display fields.",
          targetSelectors: [
            '[data-tutorial-id="settings-card-customization"]',
            '[data-tutorial-id="settings-live-preview"]',
          ],
        },
        {
          id: "settings-script-borders",
          title: "Japanese Title Script & Strength Border Styles",
          badge: "Visual Identity",
          body: "Choose between native Kanji/Kana (日本語) or Romaji subtitles, and toggle Manga Zine strength border frames to visually distinguish stronger vs. weaker entries during head-to-head sorting.",
          targetSelectors: [
            '[data-tutorial-id="settings-strength-borders"]',
            '[data-tutorial-id="settings-jp-script"]',
          ],
        },
        {
          id: "settings-appearance-filter",
          title: "Appearance & Content Filter",
          badge: "Theme & Safety",
          body: "Switch between Light Paper Zine and High-Contrast Dark Ink Zine anytime, and toggle the Hentai (Rx) Content Filter to hide adult entries across queues and rankings without deleting MAL data.",
          targetSelectors: [
            '[data-tutorial-id="settings-appearance"]',
            '[data-tutorial-id="settings-content-filter"]',
          ],
        },
        {
          id: "settings-sync-reset",
          title: "MAL Sync & Reset Data",
          badge: "Account & Library",
          body: "Re-sync newly scored anime from MyAnimeList whenever you update your list, or clear your rankings and custom collections to start fresh while keeping your synced anime metadata intact.",
          targetSelectors: [
            '[data-tutorial-id="settings-account-sync"]',
            '[data-tutorial-id="settings-reset-data"]',
          ],
        },
      ],
      mobile: [
        {
          id: "mobile-settings-card-customization",
          title: "Live Card Preview & Display Toggles",
          badge: "Card Customization",
          body: "Toggle Native Japanese Title, Relation Description, MAL Score, Season, Media Type, Source, Episodes, Runtime, Studios, and Genres — and see your changes reflected instantly in the Live Card Preview below!",
          targetSelectors: [
            '[data-tutorial-id="settings-card-customization"]',
            '[data-tutorial-id="settings-live-preview"]',
          ],
        },
        {
          id: "mobile-settings-script-borders",
          title: "Japanese Title Script & Strength Borders",
          badge: "Visual Identity",
          body: "Pick Kanji/Kana or Romaji subtitles, and preview or toggle Manga Zine strength borders that help you spot stronger vs. weaker contenders at a glance.",
          targetSelectors: [
            '[data-tutorial-id="settings-strength-borders"]',
            '[data-tutorial-id="settings-jp-script"]',
          ],
        },
        {
          id: "mobile-settings-appearance-filter",
          title: "Appearance & Content Filter",
          badge: "Theme & Safety",
          body: "Swap between Light and Dark Zine themes anytime, or turn on the Hentai (Rx) filter to keep adult titles out of your sorting queues and rankings.",
          targetSelectors: [
            '[data-tutorial-id="settings-appearance"]',
            '[data-tutorial-id="settings-content-filter"]',
          ],
        },
        {
          id: "mobile-settings-sync-reset",
          title: "MAL Sync & Reset Data",
          badge: "Account & Library",
          body: "Pull fresh scores from MyAnimeList anytime, or clear your rankings and custom lists without losing your synced anime library.",
          targetSelectors: [
            '[data-tutorial-id="settings-account-sync"]',
            '[data-tutorial-id="settings-reset-data"]',
          ],
        },
      ],
    },
  },
] as const;

export function isTutorialId(value: string | null | undefined): value is TutorialId {
  return value === "ranking-basics" || value === "endless-mode" || value === "settings-guide";
}

export function getTutorialById(id: string): TutorialDefinition | undefined {
  return TUTORIAL_DEFINITIONS.find((def) => def.id === id);
}

export function getTutorialSteps(
  id: TutorialId,
  viewport: TutorialViewport
): readonly TutorialStep[] {
  const def = getTutorialById(id);
  if (!def) {
    return [];
  }
  return def.steps[viewport];
}

export function getTutorialsForRoute(route: TutorialRouteKey): readonly TutorialDefinition[] {
  return TUTORIAL_DEFINITIONS.filter((def) => def.triggerRoutes.includes(route));
}

export function matchRouteKey(pathname: string): TutorialRouteKey | null {
  if (pathname === "/") {
    return "endless";
  }
  if (pathname === "/settings" || pathname.startsWith("/settings/")) {
    return "settings";
  }
  if (/^\/collections\/[^/]+\/sort\/?$/.test(pathname)) {
    return "sort";
  }
  return null;
}
