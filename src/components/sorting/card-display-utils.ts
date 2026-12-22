export type StrengthComparisonTier =
  | "sovereign"
  | "ascendant"
  | "contender"
  | "eclipse"
  | "underdog"
  | "prism-left"
  | "prism-right"
  | "none";

export interface StrengthTierMeta {
  label: string;
  subtitle: string;
  frameClass: string;
  badgeClass: string;
}

export const STRENGTH_TIER_META: Record<StrengthComparisonTier, StrengthTierMeta> = {
  sovereign: {
    label: "Sovereign Gold",
    subtitle: "Dominant favorite (+100+)",
    frameClass: "card-frame-sovereign",
    badgeClass: "border-amber-300/70 bg-amber-400/20 text-amber-200",
  },
  ascendant: {
    label: "Aurora Prism",
    subtitle: "Ahead (+25 to +99)",
    frameClass: "card-frame-ascendant",
    badgeClass: "border-emerald-300/70 bg-emerald-400/20 text-emerald-200",
  },
  contender: {
    label: "Celestial Amethyst",
    subtitle: "Close match edge",
    frameClass: "card-frame-contender",
    badgeClass: "border-fuchsia-300/70 bg-purple-400/20 text-fuchsia-200",
  },
  eclipse: {
    label: "Crystalline Sapphire",
    subtitle: "Close match rival",
    frameClass: "card-frame-eclipse",
    badgeClass: "border-sky-300/70 bg-sky-400/20 text-sky-200",
  },
  underdog: {
    label: "Crimson Ember",
    subtitle: "Challenger / Underdog",
    frameClass: "card-frame-underdog",
    badgeClass: "border-rose-400/70 bg-rose-500/20 text-rose-200",
  },
  "prism-left": {
    label: "Cobalt Horizon",
    subtitle: "Distinct left frame",
    frameClass: "card-frame-prism-left",
    badgeClass: "border-blue-400/60 bg-blue-500/20 text-blue-200",
  },
  "prism-right": {
    label: "Jade Mirage",
    subtitle: "Distinct right frame",
    frameClass: "card-frame-prism-right",
    badgeClass: "border-teal-400/60 bg-teal-500/20 text-teal-200",
  },
  none: {
    label: "Standard",
    subtitle: "Minimal border",
    frameClass: "card-frame-none",
    badgeClass: "border-border bg-secondary text-muted-foreground",
  },
};

export function getStrengthFrameClass(tier: StrengthComparisonTier): string {
  return STRENGTH_TIER_META[tier].frameClass;
}

/**
 * Computes two ALWAYS-DISTINCT fancy card border tiers for a pairwise comparison.
 * - When `showStrengthBorder` is true, encodes relative strength while strictly
 *   guaranteeing `left !== right` even for dead-even or uncompared matchups.
 * - When `showStrengthBorder` is false, assigns two distinct neutral fancy frames
 *   (`prism-left` vs `prism-right`) so the two cards still never share a border.
 */
export function computeStrengthComparisonTiers(
  leftScore: number,
  rightScore: number,
  leftComparisons: number,
  rightComparisons: number,
  showStrengthBorder = true
): { left: StrengthComparisonTier; right: StrengthComparisonTier } {
  if (!showStrengthBorder) {
    return { left: "prism-left", right: "prism-right" };
  }

  if (leftComparisons === 0 && rightComparisons === 0) {
    return { left: "contender", right: "eclipse" };
  }

  const effectiveLeft = leftComparisons > 0 ? leftScore : 500;
  const effectiveRight = rightComparisons > 0 ? rightScore : 500;
  const diff = effectiveLeft - effectiveRight;

  if (diff >= 100) {
    return { left: "sovereign", right: "underdog" };
  }
  if (diff <= -100) {
    return { left: "underdog", right: "sovereign" };
  }
  if (diff >= 25) {
    return { left: "ascendant", right: "underdog" };
  }
  if (diff <= -25) {
    return { left: "underdog", right: "ascendant" };
  }
  if (diff < 0) {
    return { left: "eclipse", right: "contender" };
  }
  return { left: "contender", right: "eclipse" };
}

function formatDurationMinutes(totalMinutes: number): string {
  const safeMinutes = Math.max(1, Math.round(totalMinutes));
  const hours = Math.floor(safeMinutes / 60);
  const minutes = safeMinutes % 60;
  if (hours === 0) {
    return `${minutes}m`;
  }
  if (minutes === 0) {
    return `${hours}h`;
  }
  return `${hours}h ${minutes}m`;
}

/**
 * Formats total anime runtime from MAL's `average_episode_duration` (in seconds)
 * and `num_episodes`. Multiplies by `numEpisodes` whenever `numEpisodes > 1`.
 */
export function formatTotalRuntime(
  averageEpisodeDurationSec: number | null | undefined,
  numEpisodes: number | null | undefined
): string | null {
  if (averageEpisodeDurationSec == null || averageEpisodeDurationSec <= 0) {
    return null;
  }

  if (numEpisodes != null && numEpisodes > 1) {
    const totalMinutes = (averageEpisodeDurationSec * numEpisodes) / 60;
    return formatDurationMinutes(totalMinutes);
  }

  if (numEpisodes === 1) {
    return formatDurationMinutes(averageEpisodeDurationSec / 60);
  }

  // Ongoing/unknown episode count (null or 0): clearly indicate per-episode duration
  return `${formatDurationMinutes(averageEpisodeDurationSec / 60)}/ep`;
}

/**
 * Returns formatted episode count ONLY when the anime has more than 1 episode.
 */
export function formatEpisodeCount(numEpisodes: number | null | undefined): string | null {
  if (numEpisodes == null || numEpisodes <= 1) {
    return null;
  }
  return `${numEpisodes} eps`;
}
