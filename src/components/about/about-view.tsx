import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Code2,
  Compass,
  Cpu,
  Database,
  ExternalLink,
  GitBranch,
  History,
  Infinity as InfinityIcon,
  Keyboard,
  Layers,
  Lock,
  Moon,
  Palette,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Swords,
  TestTube2,
  Trophy,
  Zap,
} from "lucide-react";
import { ChangelogSection } from "@/components/about/changelog-section";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { APP_VERSION_TAG } from "@/lib/versioning";

interface AboutViewProps {
  isSignedIn: boolean;
  username?: string | null;
}

interface FeatureItem {
  id: string;
  title: string;
  tag: string;
  accentBg: string;
  accentBadge: "default" | "secondary" | "success" | "magenta" | "outline";
  spanClass: string;
  icon: React.ComponentType<{ className?: string }>;
  summary: string;
  highlights: readonly string[];
}

interface AlgorithmItem {
  number: string;
  title: string;
  sourceFile: string;
  accentBg: string;
  formulaLabel: string;
  formula: string;
  summary: string;
  steps: readonly string[];
}

interface CreditItem {
  name: string;
  role: string;
  href?: string;
}

interface CreditGroup {
  category: string;
  accentBg: string;
  icon: React.ComponentType<{ className?: string }>;
  items: readonly CreditItem[];
}

const KEY_PILLARS = [
  {
    icon: Zap,
    title: "Modern Full-Stack",
    detail: "Built with Next.js, Prisma, Supabase, Vercel & the official MAL API v2.",
    bg: "bg-[#FFE600]",
  },
  {
    icon: Layers,
    title: "Isolated Collections",
    detail: "Every list keeps its own independent ranking state and score.",
    bg: "bg-[#00F0FF]",
  },
  {
    icon: Sparkles,
    title: "Optimistic Persistence",
    detail: "Choices apply instantly and persist after every swap so you can pause anytime.",
    bg: "bg-[#A3E635]",
  },
  {
    icon: Keyboard,
    title: "Keyboard + 4-Way Swipes",
    detail: "Click, press ← / → / Z / S, or swipe left, right, down (undo), and up (skip).",
    bg: "bg-white",
  },
  {
    icon: Moon,
    title: "Light & Dark Zine",
    detail: "High-contrast newsprint light and charcoal dark modes with zero flash.",
    bg: "bg-white",
  },
] as const;

const FEATURES: readonly FeatureItem[] = [
  {
    id: "endless-vs-focused",
    title: "Endless Mode vs. Focused Sorting",
    tag: "SORTING ARENA",
    accentBg: "bg-[#FFE600]",
    accentBadge: "default",
    spanClass: "lg:col-span-3",
    icon: InfinityIcon,
    summary:
      "Jump straight into matchups across all your rated tiers in Endless Mode, or focus on one specific custom list from start to finish.",
    highlights: [
      "Endless Mode automatically surfaces matchups from your least-active unfinished tier.",
      "Tap any score pill (Rated 10 → Rated 1) to lock Endless Mode to a single list at any time.",
      "Dedicated single-collection arenas support full keyboard shortcuts, 4-way mobile swipes, Tap-to-Focus Spotlight cards, undo, and skip.",
    ],
  },
  {
    id: "dynamic-collections",
    title: "Dynamic Filtered Collections & Strict Isolation",
    tag: "COLLECTIONS",
    accentBg: "bg-[#00F0FF]",
    accentBadge: "secondary",
    spanClass: "lg:col-span-3",
    icon: Layers,
    summary:
      "Build unlimited collections from your synced MAL library using composable filters—without ever leaking rankings between lists.",
    highlights: [
      "Filter by MAL score (1–10), studios (ANY / ALL), genres & themes (ANY / ALL), release season (Winter–Fall), year range, and title search.",
      "Each collection stores isolated CollectionItem stats (rank position, rank score, wins, losses, win rate) and its own SortingSession.",
      "Re-syncing from MAL reconciles new or removed entries without discarding prior head-to-head choices.",
    ],
  },
  {
    id: "decimal-rankings",
    title: "Global Decimal Tier Rankings & Paginated Leaderboards",
    tag: "RANKINGS",
    accentBg: "bg-[#A3E635]",
    accentBadge: "success",
    spanClass: "lg:col-span-3",
    icon: Trophy,
    summary:
      "Turn flat 1–10 buckets into continuous 3-decimal ratings with fast server-side paginated leaderboards.",
    highlights: [
      "Rated 1–9 tiers map cleanly across N.000–N.999 (e.g., 6.000–6.999) and Rated 10 spans the 10.000–100.000 masterpiece scale.",
      "Leaderboards render top and bottom anchors immediately and expand middle entries in 20-item server-paginated batches.",
      "Inspect any entry's full win/loss matchup log and flip past decisions live with instant undo.",
    ],
  },
  {
    id: "constellation-graph",
    title: "Interactive Constellation Graph",
    tag: "VISUALIZATION",
    accentBg: "bg-[#FF2E93]",
    accentBadge: "magenta",
    spanClass: "lg:col-span-3",
    icon: Sparkles,
    summary:
      "Explore your collection as a zoomable, pannable star map where every anime is a star and every comparison is a directed edge.",
    highlights: [
      "Click or hover any star to illuminate its win/loss edges, rank score, win rate, and full anime metadata.",
      "Search and jump to specific titles, toggle star labels or uncompared outer-ring entries, and zoom/pan freely.",
      "Flip any recorded matchup directly from the inspector panel with live graph recalculation and undo toast.",
    ],
  },
  {
    id: "mal-relations",
    title: "Live MAL Franchise Relations",
    tag: "LIVE CONTEXT",
    accentBg: "bg-[#FFE600]",
    accentBadge: "outline",
    spanClass: "lg:col-span-2",
    icon: GitBranch,
    summary:
      "Never confuse seasons, movies, or spin-offs mid-duel. Cards resolve live MAL franchise links into concise labels.",
    highlights: [
      'Shows verified sequel positions like "2nd entry of …" or "3rd entry of …" alongside prequels, side stories, and spin-offs.',
      "Caches fetched MAL related_anime graphs in PostgreSQL and skips noisy OP/ED music video links on main TV/Movie entries.",
    ],
  },
  {
    id: "profile-analytics",
    title: "Profile Analytics & Taste Stats",
    tag: "INSIGHTS",
    accentBg: "bg-[#00F0FF]",
    accentBadge: "outline",
    spanClass: "lg:col-span-2",
    icon: BarChart3,
    summary:
      "See how your pairwise decisions compare against MAL consensus and uncover hidden patterns in your taste.",
    highlights: [
      "Generates your Taste Persona, undefeated champions, top-chosen cards, and biggest Giant Slayer upsets vs. MAL community mean scores.",
      "Breaks down win rates across eras, years, seasons, studios, genres, formats, adaptation sources, and watch runtimes.",
    ],
  },
  {
    id: "card-customization",
    title: "Card Customization, Script & Content Filter",
    tag: "PREFERENCES",
    accentBg: "bg-[#A3E635]",
    accentBadge: "outline",
    spanClass: "lg:col-span-2",
    icon: SlidersHorizontal,
    summary:
      "Tailor comparison cards to show only the metadata you want while keeping sessions clean and spoiler-free.",
    highlights: [
      "Toggle 10 card properties individually plus dynamic Strength-Tier borders (Sovereign, Ascendant, Contender, Eclipse, Underdog).",
      "Switch Japanese subtitles between native Kanji and Romaji anytime, and enable the global Exclude Hentai (Rx) filter.",
    ],
  },
];

const ALGORITHMS: readonly AlgorithmItem[] = [
  {
    number: "01",
    title: "Exhaustive Pairwise Loop & Deterministic PRNG (Mulberry32)",
    sourceFile: "src/core/sorting/engine.ts · prng.ts",
    accentBg: "bg-[#FFE600]",
    formulaLabel: "Total Pairs & 32-bit Mulberry32",
    formula: "TotalPairs(N) = N × (N − 1) / 2   |   state = (state + 0x6D2B79F5) >>> 0",
    summary:
      "Every collection generates the complete set of unordered pairs so no ranking relies on lucky brackets. A pure deterministic Mulberry32 PRNG seeds pair ordering and left/right card orientation.",
    steps: [
      "Seeded Mulberry32 PRNG (default seed 20260101) drives Fisher-Yates shuffling and 50/50 left-right card flips (rng() >= 0.5) to remove positional bias.",
      "Every choice appends an immutable ComparisonRecord (leftId, rightId, winnerId, loserId, timestamp) to history and increments currentIndex.",
      "Undo (Z) is completely lossless: it pops the last history record and steps currentIndex − 1; Skip rotates the active pair to the end of the queue.",
      "Reconciliation (reconcileSessionItems) keeps every completed comparison and pending pair between surviving items when MAL sync adds or removes entries.",
    ],
  },
  {
    number: "02",
    title: "Smart Pair Ordering & Metadata Similarity",
    sourceFile: "src/core/sorting/similarity.ts · engine.ts",
    accentBg: "bg-[#00F0FF]",
    formulaLabel: "Weighted Similarity Score (8 MAL Attributes)",
    formula:
      "Sim(A,B) = 3.0·J(genres) + 2.5·J(studios) + 1.5·same(media) + 1.5/(1+|Δyr|/3) + 1.2·same(source) + 1.0/(1+|Δmean|/0.4) + 0.5·same(rating) + 0.3·same(season)",
    summary:
      "Instead of serving random unrelated matchups up front, the pair generator prioritizes unseen entries first and pairs them against their closest metadata peers.",
    steps: [
      "Computes Jaccard overlap J(A, B) = |A ∩ B| / |A ∪ B| for genres/themes (3.0) and studios (2.5), plus proximity decay for release year and MAL community mean score.",
      "Adds a tiny deterministic jitter (rng() × 0.001) to break exact similarity ties reproducibly, then sorts all candidate pairs descending.",
      "Runs a coverage-first wave scheduler (wave = 0, 1, 2, …): Pass 1 picks highest-similarity pairs where both entries have appeared ≤ wave times so every anime is seen immediately.",
      "Pass 2 pairs any odd-count straggler still at ≤ wave with its strongest remaining match before incrementing to the next wave.",
    ],
  },
  {
    number: "03",
    title: "Strength-Weighted Iterative Ranking & Tournament Tiebreaking",
    sourceFile: "src/core/sorting/ranking.ts",
    accentBg: "bg-[#A3E635]",
    formulaLabel: "25-Iteration Global Strength Propagation",
    formula:
      "winCredit += 0.2 + 1.6·s(opp)   |   lossPenalty += 0.2 + 1.6·(1 − s(opp))   |   s_next = (1 + winCredit) / (2 + winCredit + lossPenalty)",
    summary:
      "Raw win counts treat beating #1 and beating last place identically. Our iterative solver propagates opponent strength across the full comparison graph on every choice.",
    steps: [
      "Initializes every item to a neutral strength prior of 0.5 (Bayesian prior weight = 1.0) and iterates 25 times over the complete comparison history.",
      "Defeating a high-strength opponent awards up to 1.8 credit; losing to a weak opponent inflicts up to 1.8 penalty. Final rankScore = round(strength × 1000).",
      "Because all entries recalculate from full history on every choice or flip, an anime's rank rises automatically if opponents it beat keep winning later.",
      "Exact strength ties (to 6 decimals) are broken via a direct head-to-head mini-league among tied peers → total wins → Sonneborn–Berger score (sum of defeated opponents' wins) → fewest losses → stable ID.",
    ],
  },
  {
    number: "04",
    title: "Decimal Tier Score Mapping",
    sourceFile: "src/core/sorting/tier-score.ts",
    accentBg: "bg-[#FF2E93]",
    formulaLabel: "Continuous Linear Interpolation",
    formula:
      "Rated 1–9: S + 0.999 × (N − r)/(N − 1)  ∈ [S.000, S.999]   |   Rated 10: 10 + 90 × (N − r)/(N − 1)  ∈ [10.000, 100.000]",
    summary:
      "Converts discrete ordinal ranks inside each MAL score collection into expressive 3-decimal tier scores without distorting your original MAL rating boundaries.",
    steps: [
      "For tiers 1 through 9, rank #1 maps to S.999 (e.g., 8.999) and rank #N maps to S.000 (e.g., 8.000), spaced linearly across the tier.",
      "For tier 10 masterpieces, rank #1 ascends to 100.000 while rank #N anchors at 10.000 across a 90-point masterpiece scale.",
      "Single-entry tiers (N = 1) automatically map to the ceiling of their tier (S.999 for 1–9, or 100.000 for tier 10).",
    ],
  },
  {
    number: "05",
    title: "Endless Mode Activity Scheduler",
    sourceFile: "src/core/sorting/endless.ts",
    accentBg: "bg-[#FFE600]",
    formulaLabel: "Eligibility & Least-Active Priority Key",
    formula:
      "eligible = (completedPairs < totalPairs)   |   sort by (completedPairs ASC, completed/total ASC, score DESC, id ASC)",
    summary:
      "Balances progress evenly across all your MAL score tiers while still letting you drill down into a single tier on demand.",
    steps: [
      "If lockedCollectionId is active and unfinished, Endless Mode serves pairs exclusively from that locked list.",
      "Otherwise filters to collections with remaining matchups and selects the list with the fewest completedPairs so untouched tiers receive attention first.",
      "Ties break by lowest completion ratio (completedPairs / totalPairs), then higher MAL score tier (10 down to 1), then deterministic collection ID.",
    ],
  },
  {
    number: "06",
    title: "Constellation Graph Neighbor Layout",
    sourceFile: "src/components/collections/constellation-view.tsx",
    accentBg: "bg-[#00F0FF]",
    formulaLabel: "Golden-Angle Seed + 45-Iteration Force Layout",
    formula:
      "φ = π(3 − √5)   |   Edge pull (68px): loser +85%, winner −15%   |   Repulsion: 650/d² + collision(r_a + r_b + 26px)",
    summary:
      "Positions compared anime so defeated entries naturally cluster in the orbit of the dominant titles that beat them, without overlapping stars.",
    steps: [
      "Seeds compared entries along a golden-angle spiral ordered by rank (radius 48 → 313px) and sizes each star by win rate (+2.5px boost for Top 3).",
      "Runs 45 damped iterations combining asymmetric edge attraction (losers pull 85% toward winners; winners anchor clusters at 15%) and pairwise inverse-square repulsion.",
      "Applies a gentle radial tier restoring force clamped inside a 330px orbit, while uncompared anime rest neatly on a dual-layer outer halo (r = 370 / 404px).",
    ],
  },
  {
    number: "07",
    title: "MAL Relation Graph & Chain Traversal",
    sourceFile: "src/core/sorting/relations.ts",
    accentBg: "bg-[#A3E635]",
    formulaLabel: "Cycle-Safe Prequel Walk (O(N), Max Depth 20)",
    formula:
      "while (steps < 20 && !visited.has(id)) follow prequel → verifiedRoot ? `${ordinal(steps+1)} entry of ${root}` : `Sequel of ${direct}`",
    summary:
      "Distills complex MAL franchise webs into one accurate, noise-free subtitle per anime card.",
    steps: [
      "Walks prequel links using a visited set (max depth 20) to guarantee cycle safety; emits exact ordinals (e.g., 2nd/3rd entry of X) only when a verified root with no prequel is reached.",
      "Evaluates relation types in strict semantic priority: promotional media (Music/PV/CM) → prequel chains → parent story (Side story) → full story (Summary) → sequel (Prequel of) → spin-off → alt version/setting → summary → side story → shared characters.",
      "Suppresses noisy 'other' links pointing to music videos, PVs, or CMs (or unverified targets) on main TV and Movie entries so cards stay crisp.",
    ],
  },
];

const CREDIT_GROUPS: readonly CreditGroup[] = [
  {
    category: "Anime Data & Media",
    accentBg: "bg-[#FFE600]",
    icon: BookOpen,
    items: [
      {
        name: "MyAnimeList API v2",
        role: "Official OAuth2 PKCE (plain) auth, scored anime list sync, metadata & related_anime graph",
        href: "https://myanimelist.net/apiconfig/references/api/v2",
      },
      {
        name: "cdn.myanimelist.net",
        role: "Anime poster artwork and user profile avatars",
        href: "https://myanimelist.net",
      },
    ],
  },
  {
    category: "Core Framework & Runtime",
    accentBg: "bg-[#00F0FF]",
    icon: Code2,
    items: [
      {
        name: "Next.js 16 (App Router)",
        role: "Full-stack React framework, Server Components, Route Handlers & streaming Suspense",
        href: "https://nextjs.org",
      },
      {
        name: "React 19",
        role: "Component UI runtime and concurrent state transitions",
        href: "https://react.dev",
      },
      {
        name: "TypeScript 5.8",
        role: "Strict static typing (strict, noUncheckedIndexedAccess, zero any)",
        href: "https://www.typescriptlang.org",
      },
    ],
  },
  {
    category: "Design, UI & Motion",
    accentBg: "bg-[#A3E635]",
    icon: Palette,
    items: [
      {
        name: "Tailwind CSS v4",
        role: "Utility-first styling and Neo-Brutalist light/dark theme tokens",
        href: "https://tailwindcss.com",
      },
      {
        name: "shadcn/ui & Radix UI",
        role: "Accessible primitives (Dialog, Checkbox, Label, Progress, Separator, Slot) + CVA",
        href: "https://ui.shadcn.com",
      },
      {
        name: "Framer Motion",
        role: "Tactile arena animations and swipe gesture feedback",
        href: "https://www.framer.com/motion/",
      },
      {
        name: "Lucide Icons",
        role: "Open-source vector icon pack across navigation, cards, and graphs",
        href: "https://lucide.dev",
      },
      {
        name: "Google Fonts",
        role: "Archivo Black (display), Space Mono (monospace), and Plus Jakarta Sans (body)",
        href: "https://fonts.google.com",
      },
    ],
  },
  {
    category: "Database, ORM & Validation",
    accentBg: "bg-[#FF2E93]",
    icon: Database,
    items: [
      {
        name: "Prisma ORM 6",
        role: "Type-safe PostgreSQL schema, migrations, and query client",
        href: "https://www.prisma.io",
      },
      {
        name: "PostgreSQL & Supabase",
        role: "Managed relational storage for synced entries, collections & AES-256-GCM encrypted tokens",
        href: "https://supabase.com",
      },
      {
        name: "Zod v4",
        role: "Runtime schema validation for MAL API payloads, filters, session JSON & env vars",
        href: "https://zod.dev",
      },
    ],
  },
  {
    category: "Testing & Code Quality",
    accentBg: "bg-[#FFE600]",
    icon: TestTube2,
    items: [
      {
        name: "Vitest & V8 Coverage",
        role: "Unit & integration testing with ≥ 90% coverage gate on src/core/",
        href: "https://vitest.dev",
      },
      {
        name: "Playwright",
        role: "End-to-end browser verification across Desktop (1280×800) & Mobile (360×800)",
        href: "https://playwright.dev",
      },
      {
        name: "ESLint & Commitlint",
        role: "Zero-warning static linting and Conventional Commits enforcement",
        href: "https://eslint.org",
      },
    ],
  },
  {
    category: "Hosting, CI/CD & Security",
    accentBg: "bg-[#00F0FF]",
    icon: ShieldCheck,
    items: [
      {
        name: "Vercel",
        role: "Serverless Next.js hosting and preview deployments",
        href: "https://vercel.com",
      },
      {
        name: "GitHub Actions",
        role: "Automated CI (lint, typecheck, unit tests, build, PostgreSQL + Playwright E2E)",
        href: "https://github.com/features/actions",
      },
      {
        name: "CodeQL, npm audit, OSV-Scanner & Trivy",
        role: "4-source security pipeline scanning code, dependencies, lockfiles & secrets daily",
        href: "https://docs.github.com/en/code-security/code-scanning",
      },
    ],
  },
];

export function AboutView({ isSignedIn, username }: AboutViewProps) {
  return (
    <div className="min-w-0 space-y-10 sm:space-y-14" data-testid="about-page">
      {/* =====================================================================
          HERO / OVERVIEW
         ===================================================================== */}
      <section
        id="overview"
        data-testid="about-hero"
        className="relative overflow-hidden rounded-[2px] border-[3px] border-black bg-white p-5 shadow-[5px_5px_0px_#000000] sm:p-8 sm:shadow-[6px_6px_0px_#000000]"
      >
        <div
          aria-hidden="true"
          className="zine-halftone pointer-events-none absolute inset-x-0 top-0 h-3 border-b-2 border-black bg-[#FFE600]"
        />

        <div className="mt-3 space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">ISSUE #00 • TECHNICAL ZINE</Badge>
            <Badge variant="secondary">{APP_VERSION_TAG}</Badge>
          </div>

          <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
            <div className="min-w-0 space-y-4 lg:col-span-7">
              <h1 className="font-display text-3xl uppercase leading-[1.04] tracking-tight text-black sm:text-5xl">
                About MAL Pairwise{" "}
                <span className="inline-block -rotate-1 border-[3px] border-black bg-[#FFE600] px-2.5 py-0.5 text-black shadow-[4px_4px_0px_#000000]">
                  Ranker
                </span>
              </h1>

              <p className="text-sm font-medium leading-relaxed text-[#27272A] sm:text-base">
                MyAnimeList&apos;s 1–10 score scale is great for rough tiers, but it collapses
                dozens of shows into the exact same bucket.{" "}
                <strong className="font-bold text-black">MAL Pairwise Ranker</strong> solves that
                by turning ranking into fast, tactile head-to-head matchups—comparing two anime at a
                time until every tie in a collection is resolved into a true personal order.
              </p>

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {isSignedIn ? (
                  <>
                    <Button asChild size="default">
                      <Link href="/">
                        <Swords className="h-4 w-4" />
                        Back to Endless Arena
                      </Link>
                    </Button>
                    <Button asChild variant="secondary" size="default">
                      <Link href="/dashboard">
                        <Layers className="h-4 w-4" />
                        My Collections
                      </Link>
                    </Button>
                  </>
                ) : (
                  <Button asChild size="lg" className="shadow-[5px_5px_0px_#000000]">
                    <a href="/api/auth/mal">
                      Connect to MAL
                      <ArrowRight className="h-4 w-4" />
                    </a>
                  </Button>
                )}
              </div>

              {isSignedIn && username ? (
                <p className="font-mono text-[11px] font-bold uppercase text-[#3F3F46]">
                  Signed in as <span className="text-black">{username}</span> • Your rankings are
                  encrypted &amp; synced to your account
                </p>
              ) : null}
            </div>

            {/* Why Pairwise Beats Raw 1–10 Callout */}
            <div className="min-w-0 rounded-[2px] border-[3px] border-black bg-[#F4F0EA] p-4 shadow-[4px_4px_0px_#000000] lg:col-span-5">
              <div className="mb-3 flex items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-[#00F0FF] text-black">
                  <Scale className="h-4 w-4" />
                </span>
                <h2 className="font-display text-sm uppercase tracking-tight text-black">
                  Why Pairwise Beats Raw 1–10
                </h2>
              </div>
              <ul className="space-y-2.5 text-xs font-medium leading-relaxed text-[#27272A] sm:text-sm">
                <li className="flex gap-2">
                  <span className="mt-1 h-2 w-2 shrink-0 border border-black bg-[#FFE600]" />
                  <span>
                    <strong className="text-black">Zero scale drift:</strong> Choosing between A and
                    B is far more consistent than deciding whether a show is &ldquo;7.6&rdquo; or
                    &ldquo;7.8&rdquo;.
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="mt-1 h-2 w-2 shrink-0 border border-black bg-[#00F0FF]" />
                  <span>
                    <strong className="text-black">Breaks giant score ties:</strong> Separate fifty
                    &ldquo;8/10&rdquo; anime into a crisp, ordered 8.000–8.999 leaderboard.
                  </span>
                </li>
                <li className="flex gap-2">
                  <span className="mt-1 h-2 w-2 shrink-0 border border-black bg-[#A3E635]" />
                  <span>
                    <strong className="text-black">Context-aware lists:</strong> Rank the same anime
                    independently inside &ldquo;Rated 8&rdquo;, &ldquo;Madhouse&rdquo;, or
                    &ldquo;Sci-Fi&rdquo;.
                  </span>
                </li>
              </ul>
            </div>
          </div>

          {/* 5 Core Pillars Strip */}
          <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-5">
            {KEY_PILLARS.map(({ icon: Icon, title, detail, bg }) => (
              <div
                key={title}
                className={`min-w-0 rounded-[2px] border-2 border-black p-3 shadow-[3px_3px_0px_#000000] ${bg}`}
              >
                <div className="mb-1.5 flex items-center gap-2">
                  <Icon className="h-4 w-4 shrink-0 text-black" />
                  <p className="font-display text-xs uppercase tracking-tight text-black">{title}</p>
                </div>
                <p className="text-xs font-medium leading-snug text-black/80">{detail}</p>
              </div>
            ))}
          </div>

          {/* Quick Jump Anchor Bar */}
          <nav
            aria-label="About page sections"
            className="flex flex-wrap items-center gap-2 border-t-2 border-black pt-4"
          >
            <span className="font-mono text-[11px] font-bold uppercase text-[#3F3F46]">
              Jump to:
            </span>
            <a
              href="#features"
              className="zine-press inline-flex items-center gap-1.5 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_#000000] hover:bg-[#FFE600]"
            >
              <Sparkles className="h-3 w-3" />
              Features (7)
            </a>
            <a
              href="#algorithms"
              className="zine-press inline-flex items-center gap-1.5 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_#000000] hover:bg-[#00F0FF]"
            >
              <Cpu className="h-3 w-3" />
              Algorithms (7)
            </a>
            <a
              href="#credits"
              className="zine-press inline-flex items-center gap-1.5 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_#000000] hover:bg-[#A3E635]"
            >
              <ShieldCheck className="h-3 w-3" />
              Credits &amp; Stack
            </a>
            <a
              href="#changelog"
              className="zine-press inline-flex items-center gap-1.5 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 py-1 font-mono text-[11px] font-bold uppercase text-black shadow-[2px_2px_0px_#000000] hover:bg-[#FF2E93] hover:text-white"
            >
              <History className="h-3 w-3" />
              Changelog
            </a>
          </nav>
        </div>
      </section>

      {/* =====================================================================
          FEATURE SHOWCASE (RESPONSIVE BENTO GRID)
         ===================================================================== */}
      <section id="features" data-testid="about-features" className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <Badge variant="secondary">SECTION 01 • CAPABILITIES</Badge>
            <h2 className="font-display text-2xl uppercase tracking-tight text-black sm:text-3xl">
              Feature Showcase
            </h2>
          </div>
          <p className="max-w-xl text-xs font-medium text-[#3F3F46] sm:text-sm">
            Every workflow is designed for speed on both desktop keyboards and one-handed mobile
            sessions—with focused, distraction-free UX.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-6">
          {FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <Card key={feature.id} className={`flex flex-col overflow-hidden ${feature.spanClass}`}>
                <div className={`h-2.5 w-full border-b-2 border-black ${feature.accentBg}`} />
                <CardHeader className="pb-3">
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <Badge variant={feature.accentBadge}>{feature.tag}</Badge>
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[2px] border-2 border-black shadow-[2px_2px_0px_#000000] ${feature.accentBg}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <CardTitle>{feature.title}</CardTitle>
                  <CardDescription className="pt-1 font-medium leading-relaxed">
                    {feature.summary}
                  </CardDescription>
                </CardHeader>
                <CardContent className="mt-auto space-y-2">
                  <ul className="space-y-1.5 border-t-2 border-black pt-3 text-xs leading-relaxed text-[#27272A]">
                    {feature.highlights.map((point) => (
                      <li key={point} className="flex gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-black" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      {/* =====================================================================
          HOW THE ALGORITHMS WORK
         ===================================================================== */}
      <section id="algorithms" data-testid="about-algorithms" className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <Badge variant="default">SECTION 02 • UNDER THE HOOD</Badge>
            <h2 className="font-display text-2xl uppercase tracking-tight text-black sm:text-3xl">
              How the Algorithms Work
            </h2>
          </div>
          <p className="max-w-xl text-xs font-medium text-[#3F3F46] sm:text-sm">
            The core sorting, similarity, ranking, decimal tier, scheduling, and relation engines
            live in pure, framework-free TypeScript (<code className="font-mono">src/core/sorting/</code>)
            verified with ≥ 90% Vitest coverage.
          </p>
        </div>

        <div className="space-y-4">
          {ALGORITHMS.map((algo) => (
            <Card key={algo.number} className="overflow-hidden">
              <div className="grid grid-cols-1 lg:grid-cols-12">
                {/* Left Index / Title Banner */}
                <div
                  className={`flex flex-col justify-between gap-3 border-b-[3px] border-black p-4 sm:p-5 lg:col-span-4 lg:border-r-[3px] lg:border-b-0 ${algo.accentBg}`}
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex rounded-[2px] border-2 border-black bg-white px-2 py-0.5 font-display text-xs uppercase text-black shadow-[2px_2px_0px_#000000]">
                        ALGO {algo.number}
                      </span>
                      <span className="rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2 py-0.5 font-mono text-[10px] font-bold text-black">
                        {algo.sourceFile}
                      </span>
                    </div>
                    <h3 className="font-display text-lg uppercase leading-snug tracking-tight">
                      {algo.title}
                    </h3>
                  </div>
                  <p className="text-xs font-medium leading-relaxed opacity-90 sm:text-sm">
                    {algo.summary}
                  </p>
                </div>

                {/* Right Formula & Mechanics */}
                <div className="min-w-0 space-y-4 p-4 sm:p-6 lg:col-span-8">
                  <div className="min-w-0 rounded-[2px] border-2 border-black bg-[#F4F0EA] p-3 shadow-[3px_3px_0px_#000000]">
                    <p className="mb-1 font-mono text-[10px] font-bold uppercase tracking-wider text-[#3F3F46]">
                      {algo.formulaLabel}
                    </p>
                    <p className="overflow-x-auto break-words font-mono text-xs font-bold leading-relaxed text-black">
                      {algo.formula}
                    </p>
                  </div>

                  <ol className="space-y-2 text-xs leading-relaxed text-[#27272A] sm:text-sm">
                    {algo.steps.map((step, index) => (
                      <li key={step} className="flex items-start gap-2.5">
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-[#F4F0EA] font-mono text-[10px] font-bold text-black">
                          {index + 1}
                        </span>
                        <span className="min-w-0">{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* =====================================================================
          SECURITY & PRIVACY MINI-BANNER
         ===================================================================== */}
      <section className="rounded-[2px] border-[3px] border-black bg-[#FFE600] p-5 shadow-[5px_5px_0px_#000000] sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-white text-black shadow-[3px_3px_0px_#000000]">
              <Lock className="h-5 w-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <h2 className="font-display text-base uppercase tracking-tight text-black sm:text-lg">
                Security &amp; Token Privacy by Default
              </h2>
              <p className="text-xs font-medium leading-relaxed text-black/80 sm:text-sm">
                Authenticates via official MAL API v2 OAuth2 PKCE (<code className="font-mono">plain</code>),
                encrypts access &amp; refresh tokens at rest using AES-256-GCM, and maintains
                sessions strictly through HTTP-only, <code className="font-mono">SameSite=Lax</code>{" "}
                signed cookies. Read-only list sync—your MAL scores are never overwritten.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          CREDITS & EXTERNAL SOURCES
         ===================================================================== */}
      <section id="credits" data-testid="about-credits" className="min-w-0 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="space-y-1">
            <Badge variant="success">SECTION 03 • ATTRIBUTIONS</Badge>
            <h2 className="font-display text-2xl uppercase tracking-tight text-black sm:text-3xl">
              Credits &amp; External Sources
            </h2>
          </div>
          <p className="max-w-xl text-xs font-medium text-[#3F3F46] sm:text-sm">
            Built with open-source libraries, official MyAnimeList data, managed cloud
            infrastructure, and automated multi-source security scanning.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {CREDIT_GROUPS.map((group) => {
            const Icon = group.icon;
            return (
              <Card key={group.category} className="flex flex-col overflow-hidden">
                <CardHeader className={`border-b-2 border-black py-3.5 ${group.accentBg}`}>
                  <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{group.category}</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex-1 pt-4">
                  <ul className="divide-y-2 divide-black">
                    {group.items.map((item) => (
                      <li key={item.name} className="py-2.5 first:pt-0 last:pb-0">
                        <div className="flex items-start justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-black">
                            {item.name}
                          </span>
                          {item.href ? (
                            <a
                              href={item.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Visit ${item.name}`}
                              className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border border-black bg-[#F4F0EA] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black transition-colors hover:bg-[#FFE600]"
                            >
                              <span>Docs</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </a>
                          ) : null}
                        </div>
                        <p className="mt-1 text-xs leading-snug text-[#3F3F46]">{item.role}</p>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            );
          })}
        </div>

        {/* Historical Founding-Value Note */}
        <div
          data-testid="about-origin-note"
          className="rounded-[2px] border-[3px] border-black bg-[#F4F0EA] p-4 shadow-[4px_4px_0px_#000000] sm:p-5"
        >
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-white text-black shadow-[2px_2px_0px_#000000]">
              <Compass className="h-4 w-4" />
            </span>
            <div className="min-w-0 space-y-1">
              <h3 className="font-display text-sm uppercase tracking-tight text-black sm:text-base">
                Origin Note — Founding Engineering Value
              </h3>
              <p className="text-xs font-medium leading-relaxed text-[#27272A] sm:text-sm">
                At the beginning of development, building with a zero-cost mindset was a core
                founding value—shaping lean architecture choices, pure TypeScript core engines, and
                thoughtful use of open-source tools and standard cloud primitives. As the application
                evolves, infrastructure and tooling decisions prioritize reliability and user
                experience while preserving that original craft and simplicity.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================================
          APP CHANGELOG (GROUPED BY VERSION, COLLAPSED TO LATEST)
         ===================================================================== */}
      <ChangelogSection />

      {/* Footer note */}
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t-[3px] border-black pt-4 font-mono text-[11px] font-bold uppercase text-[#3F3F46]">
        <span>MAL Pairwise Ranker • Independent fan project using MyAnimeList API v2</span>
        <span>Not affiliated with or endorsed by MyAnimeList Co., Ltd.</span>
      </footer>
    </div>
  );
}
