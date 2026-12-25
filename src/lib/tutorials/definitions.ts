export type TutorialId =
  | "ranking-basics"
  | "endless-mode"
  | "settings-guide"
  | "constellation-guide";

export type TutorialViewport = "mobile" | "desktop";

export type TutorialRouteKey = "endless" | "sort" | "settings" | "constellation";

export type TutorialAction =
  | "ranking:pick"
  | "ranking:inspect-open"
  | "ranking:inspect-close"
  | "ranking:undo"
  | "ranking:skip"
  | "endless:lock-list"
  | "endless:unlock-all"
  | "endless:open-link"
  | "settings:toggle-card-field"
  | "settings:script-or-border"
  | "settings:appearance-or-filter"
  | "settings:sync-or-reset"
  | "constellation:navigate"
  | "constellation:select-node"
  | "constellation:manage-view";

export interface TutorialStep {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  /** Short action instruction telling the user what to interact with to advance. */
  readonly actionPrompt: string;
  /** Real UI actions that complete/advance this step automatically. */
  readonly requiredActions: readonly TutorialAction[];
  /**
   * Optional follow-up action when a step opens a transient modal (like Spotlight):
   * once `requiredActions` fires, the overlay lets the modal stay unblocked and
   * advances when `waitForCloseAction` fires.
   */
  readonly waitForCloseAction?: TutorialAction;
  readonly waitForClosePrompt?: string;
  readonly targetSelectors: readonly string[];
  readonly badge?: string;
  readonly tip?: string;
}

export interface TutorialDefinition {
  readonly id: TutorialId;
  readonly title: string;
  readonly shortTitle: string;
  /** Ultra-slim CTA label shown on the hovering prompt pill. */
  readonly promptCta: string;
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
  "constellation-guide",
] as const;

export const TUTORIAL_DEFINITIONS: readonly TutorialDefinition[] = [
  {
    id: "ranking-basics",
    title: "Pairwise Ranking Essentials",
    shortTitle: "Ranking Basics",
    promptCta: "Quick ranking tour?",
    description:
      "Hands-on walkthrough: pick a winner, inspect Spotlight details, undo losslessly, and skip tough matchups.",
    viewportLabel: "Mobile & Desktop",
    triggerRoutes: ["sort", "endless"],
    launchHref: "/",
    steps: {
      desktop: [
        {
          id: "desktop-pick",
          title: "Pick Left or Right",
          badge: "Click or ← / →",
          body: "Click either anime card — or press the Left (←) or Right (→) arrow key — to pick your winner in this matchup.",
          actionPrompt: "Try it: Click a card or press ← / →",
          requiredActions: ["ranking:pick"],
          targetSelectors: [
            '[data-tutorial-id="arena-cards-stage"]',
            '[data-testid="card-left"]',
            '[data-testid="pairwise-arena"]',
            '[data-testid="endless-arena"]',
          ],
        },
        {
          id: "desktop-details",
          title: "Inspect Full Details",
          badge: "Spotlight Card",
          body: "Click the bottom-right Details (i) button on a card to open the Spotlight view with full studios, genres, and MAL relations.",
          actionPrompt: "Try it: Click the (i) Details button on a card",
          requiredActions: ["ranking:inspect-open"],
          waitForCloseAction: "ranking:inspect-close",
          waitForClosePrompt: "Spotlight open! Close (×) or pick it to continue",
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
          body: "Changed your mind? Click Undo or press Z anytime for a lossless undo that cleanly restores your previous matchup.",
          actionPrompt: "Try it: Click Undo or press Z",
          requiredActions: ["ranking:undo"],
          targetSelectors: [
            '[data-testid="undo-button"]',
            '[data-testid="endless-undo-button"]',
          ],
        },
        {
          id: "desktop-skip",
          title: "Skip Tough Matchup",
          badge: "Skip or S",
          body: "Torn between two favorites? Click Skip (or press S) to push this pair to the back of the queue for later.",
          actionPrompt: "Try it: Click Skip or press S to finish",
          requiredActions: ["ranking:skip"],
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
          body: "Swipe left to pick the left card, or swipe right to pick the right card — or tap a card to open Spotlight and tap again to pick!",
          actionPrompt: "Try it: Swipe ← / → (or tap card → tap Spotlight)",
          requiredActions: ["ranking:pick"],
          targetSelectors: [
            '[data-tutorial-id="arena-cards-stage"]',
            '[data-testid="card-left"]',
            '[data-testid="pairwise-arena"]',
            '[data-testid="endless-arena"]',
          ],
        },
        {
          id: "mobile-tap-details",
          title: "Tap a Card for Details",
          badge: "Center Spotlight",
          body: "Tap either anime card to enlarge it in the hovering center Spotlight card with studios, genres, runtime, and MAL relations.",
          actionPrompt: "Try it: Tap either card to open Spotlight",
          requiredActions: ["ranking:inspect-open"],
          waitForCloseAction: "ranking:inspect-close",
          waitForClosePrompt: "Spotlight open! Close (×) or tap it to pick & continue",
          targetSelectors: [
            '[data-tutorial-id="arena-cards-stage"]',
            '[data-testid="card-right"]',
            '[data-testid="card-left"]',
          ],
        },
        {
          id: "mobile-swipe-undo",
          title: "Swipe Down (or Tap Undo)",
          badge: "Swipe ↓",
          body: "Made a misclick? Swipe straight down on the arena stage — or tap Undo — to roll back your last pick losslessly.",
          actionPrompt: "Try it: Swipe ↓ or tap Undo",
          requiredActions: ["ranking:undo"],
          targetSelectors: [
            '[data-testid="undo-button"]',
            '[data-testid="endless-undo-button"]',
          ],
        },
        {
          id: "mobile-swipe-skip",
          title: "Swipe Up (or Tap Skip)",
          badge: "Swipe ↑",
          body: "Stuck on a close call? Swipe straight up or tap Skip to send this pair to the end of your queue.",
          actionPrompt: "Try it: Swipe ↑ or tap Skip to finish",
          requiredActions: ["ranking:skip"],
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
    promptCta: "Endless Mode tour?",
    description:
      "Hands-on guide to Endless auto-rotation vs. Single-Collection sorting, locking onto a specific list, and jumping to rankings.",
    viewportLabel: "Mobile & Desktop",
    triggerRoutes: ["endless"],
    launchHref: "/",
    steps: {
      desktop: [
        {
          id: "endless-lock-filter",
          title: "Endless Mode vs. Locking a List",
          badge: "Rate-Lock Strip",
          body: "Endless Mode auto-rotates across all unfinished lists (least-active first), unlike Single-Collection Sorting which locks you into one list. Click any Rated N or custom list pill to lock into that list.",
          actionPrompt: "Try it: Click any Rated N collection pill to lock it",
          requiredActions: ["endless:lock-list"],
          targetSelectors: [
            '[data-tutorial-id="endless-lock-pills"]',
            '[data-tutorial-id="endless-mode-strip"]',
          ],
        },
        {
          id: "endless-return-all",
          title: "Return to Endless All",
          badge: "Auto-Rotation",
          body: "Locked! Now only matchups from that list appear. Click Endless (or click the locked pill again) to resume rotating across every unfinished collection.",
          actionPrompt: "Try it: Click Endless to unlock all lists",
          requiredActions: ["endless:unlock-all"],
          targetSelectors: [
            '[data-testid="mode-endless-button"]',
            '[data-tutorial-id="endless-mode-strip"]',
          ],
        },
        {
          id: "endless-jump-rankings",
          title: "Jump to Rankings or Keep Ranking",
          badge: "Live Progress",
          body: "Every pick saves automatically. Click Rankings or Constellation right from the progress bar to inspect standings — or pick a card below to jump straight in!",
          actionPrompt: "Try it: Click Rankings/Constellation or pick a card to finish",
          requiredActions: ["endless:open-link", "ranking:pick"],
          targetSelectors: [
            '[data-tutorial-id="endless-collection-links"]',
            '[data-tutorial-id="endless-mode-strip"]',
          ],
        },
      ],
      mobile: [
        {
          id: "mobile-endless-lock-filter",
          title: "Endless Mode vs. Locking a List",
          badge: "Swipe Strip",
          body: "Endless Mode balances all unfinished lists automatically (least-active first). Tap any Rated N or custom list pill to lock into just that list.",
          actionPrompt: "Try it: Tap any Rated N pill to lock it",
          requiredActions: ["endless:lock-list"],
          targetSelectors: [
            '[data-tutorial-id="endless-lock-pills"]',
            '[data-tutorial-id="endless-mode-strip"]',
          ],
        },
        {
          id: "mobile-endless-return-all",
          title: "Return to Endless All",
          badge: "Auto-Rotation",
          body: "Locked to one list! Tap Endless (or tap the locked pill again) to go back to rotating across all your lists.",
          actionPrompt: "Try it: Tap Endless to unlock all lists",
          requiredActions: ["endless:unlock-all"],
          targetSelectors: [
            '[data-testid="mode-endless-button"]',
            '[data-tutorial-id="endless-mode-strip"]',
          ],
        },
        {
          id: "mobile-endless-jump-rankings",
          title: "Jump to Rankings or Keep Ranking",
          badge: "Quick Nav",
          body: "Use the bottom nav bar to check Global Rankings or open a list — or swipe a card to start ranking right away!",
          actionPrompt: "Try it: Swipe a card or tap Rankings to finish",
          requiredActions: ["endless:open-link", "ranking:pick"],
          targetSelectors: [
            '[data-testid="mobile-bottom-nav"]',
            '[data-tutorial-id="arena-cards-stage"]',
          ],
        },
      ],
    },
  },
  {
    id: "settings-guide",
    title: "Settings & Card Customization",
    shortTitle: "Settings Guide",
    promptCta: "Card setup tour?",
    description:
      "Hands-on tour of Live Card Preview toggles, Japanese title scripts, Manga Zine strength borders, theme switching, and content filtering.",
    viewportLabel: "Mobile & Desktop",
    triggerRoutes: ["settings"],
    launchHref: "/settings",
    steps: {
      desktop: [
        {
          id: "settings-card-customization",
          title: "Live Card Preview & Display Toggles",
          badge: "Card Customization",
          body: "Customize every comparison card field — Native Japanese Title, Relation Description, MAL Score, Season, Media Type, Source, Episodes, Runtime, Studios, and Genres — and watch the Live Card Preview update instantly!",
          actionPrompt: "Try it: Toggle any Card Display property",
          requiredActions: ["settings:toggle-card-field"],
          tip: "Practice mode — changes made during this tour won't overwrite your saved settings.",
          targetSelectors: [
            '[data-tutorial-id="settings-card-customization"]',
            '[data-tutorial-id="settings-live-preview"]',
          ],
        },
        {
          id: "settings-script-borders",
          title: "Strength Border Styles & Japanese Script",
          badge: "Visual Identity",
          body: "Preview Manga Zine strength border frames (to visually distinguish stronger vs. weaker contenders) or switch between Kanji (日本語) and Romaji titles.",
          actionPrompt: "Try it: Click a border frame style, toggle borders, or switch JP script",
          requiredActions: ["settings:script-or-border"],
          targetSelectors: [
            '[data-tutorial-id="settings-strength-borders"]',
            '[data-tutorial-id="settings-jp-script"]',
          ],
        },
        {
          id: "settings-appearance-filter",
          title: "Appearance Theme & Content Filter",
          badge: "Theme & Safety",
          body: "Flip between Light Paper Zine and Dark Ink Zine anytime, or toggle the Hentai (Rx) Content Filter to hide adult entries without losing MAL metadata.",
          actionPrompt: "Try it: Switch Light/Dark theme or toggle Content Filter to finish",
          requiredActions: ["settings:appearance-or-filter"],
          tip: "You can also re-sync from MAL or reset rankings anytime at the top & bottom of Settings.",
          targetSelectors: [
            '[data-tutorial-id="settings-appearance"]',
            '[data-tutorial-id="settings-content-filter"]',
          ],
        },
      ],
      mobile: [
        {
          id: "mobile-settings-card-customization",
          title: "Live Card Preview & Display Toggles",
          badge: "Card Customization",
          body: "Toggle Native Japanese Title, Relation Description, MAL Score, Season, Media Type, Source, Episodes, Runtime, Studios, and Genres — watch the Live Card Preview update immediately!",
          actionPrompt: "Try it: Tap any Card Display property toggle",
          requiredActions: ["settings:toggle-card-field"],
          tip: "Practice mode — changes made during this tour won't overwrite your saved settings.",
          targetSelectors: [
            '[data-tutorial-id="settings-card-customization"]',
            '[data-tutorial-id="settings-live-preview"]',
          ],
        },
        {
          id: "mobile-settings-script-borders",
          title: "Strength Borders & Japanese Script",
          badge: "Visual Identity",
          body: "Tap any Manga Zine border style to preview card strength frames, or switch between Kanji and Romaji subtitles.",
          actionPrompt: "Try it: Tap a border style, toggle borders, or switch JP script",
          requiredActions: ["settings:script-or-border"],
          targetSelectors: [
            '[data-tutorial-id="settings-strength-borders"]',
            '[data-tutorial-id="settings-jp-script"]',
          ],
        },
        {
          id: "mobile-settings-appearance-filter",
          title: "Appearance & Content Filter",
          badge: "Theme & Safety",
          body: "Swap between Light and Dark Zine themes anytime, or enable the Hentai (Rx) filter across your collections and rankings.",
          actionPrompt: "Try it: Tap Light/Dark mode or Content Filter to finish",
          requiredActions: ["settings:appearance-or-filter"],
          tip: "Re-sync scored entries from MAL or reset rankings anytime from Settings.",
          targetSelectors: [
            '[data-tutorial-id="settings-appearance"]',
            '[data-tutorial-id="settings-content-filter"]',
          ],
        },
      ],
    },
  },
  {
    id: "constellation-guide",
    title: "Constellation Graph Map",
    shortTitle: "Graph Guide",
    promptCta: "Graph map tour?",
    description:
      "Hands-on guide to reading neighbor-clustered win/loss arrows, panning & zooming, searching stars, and editing matchups inline.",
    viewportLabel: "Mobile & Desktop",
    triggerRoutes: ["constellation"],
    launchHref: "/constellation",
    steps: {
      desktop: [
        {
          id: "constellation-desktop-navigate",
          title: "Read Clusters & Navigate",
          badge: "Drag, Scroll & Search",
          body: "Top winners anchor clusters near the center while defeated entries orbit closer to the anime that beat them. Green arrows show wins; magenta arrows show losses. Drag to pan, scroll to zoom, click Fit, or search any title.",
          actionPrompt: "Try it: Drag/zoom the map, click Fit, or search an anime",
          requiredActions: ["constellation:navigate"],
          targetSelectors: [
            '[data-tutorial-id="constellation-stage"]',
            '[data-tutorial-id="constellation-search"]',
          ],
        },
        {
          id: "constellation-desktop-select",
          title: "Select a Star to Inspect",
          badge: "Node Inspector",
          body: "Click any star on the canvas — or pick one from Search or Top Stars — to highlight its direct win/loss web and open its full comparison record in the Inspector.",
          actionPrompt: "Try it: Click any star (or pick one from Top Stars / Search)",
          requiredActions: ["constellation:select-node"],
          targetSelectors: [
            '[data-tutorial-id="constellation-stage"]',
            '[data-tutorial-id="constellation-inspector-panel"]',
          ],
        },
        {
          id: "constellation-desktop-manage",
          title: "Focus Web & Flip Matchups",
          badge: "Focus & Direct Edit",
          body: "Toggle Focus mode to isolate just the selected star's 1-hop neighborhood, or click Flip on any win/loss row in the Inspector to reverse a decision immediately with floating Undo.",
          actionPrompt: "Try it: Toggle Focus mode or Flip a matchup to finish",
          requiredActions: ["constellation:manage-view"],
          tip: "Switch collections anytime from the Collection Selector at the top.",
          targetSelectors: [
            '[data-tutorial-id="constellation-mode-toggle"]',
            '[data-tutorial-id="constellation-inspector-panel"]',
          ],
        },
      ],
      mobile: [
        {
          id: "constellation-mobile-navigate",
          title: "Pinch, Pan & Read Clusters",
          badge: "Touch & Search",
          body: "Defeated anime orbit closer to the titles that beat them (green = beat, magenta = lost). Drag with one finger to pan, pinch with two fingers to zoom, tap Fit/+, or search any title.",
          actionPrompt: "Try it: Pan/pinch, tap + / Fit, or search an anime",
          requiredActions: ["constellation:navigate"],
          targetSelectors: [
            '[data-tutorial-id="constellation-stage"]',
            '[data-tutorial-id="constellation-search"]',
          ],
        },
        {
          id: "constellation-mobile-select",
          title: "Tap a Star for Inspector",
          badge: "Slide-Up Sheet",
          body: "Tap any star on the map — or pick a title from Search — to slide up the Node Inspector with rank, record, and direct matchup history.",
          actionPrompt: "Try it: Tap any star (or pick a title from Search)",
          requiredActions: ["constellation:select-node"],
          targetSelectors: [
            '[data-tutorial-id="constellation-stage"]',
            '[data-tutorial-id="constellation-search"]',
          ],
        },
        {
          id: "constellation-mobile-manage",
          title: "Focus Web & Flip Results",
          badge: "Focus & Edit",
          body: "Tap Focus to isolate a star's direct matchup neighborhood, or tap Flip inside the Inspector to edit any comparison with instant floating Undo.",
          actionPrompt: "Try it: Tap Focus mode or Flip a matchup to finish",
          requiredActions: ["constellation:manage-view"],
          tip: "Switch between collections anytime using the Collection Selector above.",
          targetSelectors: [
            '[data-tutorial-id="constellation-mode-toggle"]',
            '[data-tutorial-id="constellation-inspector-panel"]',
          ],
        },
      ],
    },
  },
] as const;

export function isTutorialId(value: string | null | undefined): value is TutorialId {
  return (
    value === "ranking-basics" ||
    value === "endless-mode" ||
    value === "settings-guide" ||
    value === "constellation-guide"
  );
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
  if (
    pathname === "/constellation" ||
    pathname.startsWith("/constellation/") ||
    /^\/collections\/[^/]+\/constellation\/?$/.test(pathname)
  ) {
    return "constellation";
  }
  return null;
}
