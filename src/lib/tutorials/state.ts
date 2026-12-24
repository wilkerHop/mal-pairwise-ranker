import {
  getTutorialsForRoute,
  TUTORIAL_IDS,
  type TutorialId,
  type TutorialRouteKey,
} from "./definitions";

export const TUTORIALS_STORAGE_KEY = "mal_ranker_tutorials_v1";
export const PENDING_TUTORIAL_STORAGE_KEY = "mal_ranker_pending_tutorial_v1";

/** Default cooldown before showing a subtle re-hint after dismissal (24 hours). */
export const DEFAULT_HINT_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/** Default number of route visits after dismissal before showing a subtle re-hint. */
export const DEFAULT_HINT_VISIT_THRESHOLD = 3;

export type TutorialStatus = "unseen" | "dismissed" | "completed";

export interface TutorialProgressRecord {
  status: TutorialStatus;
  dismissedAt: number | null;
  permanentlyMuted: boolean;
  visitCount: number;
  lastHintedAt: number | null;
}

export type TutorialStorageState = Record<TutorialId, TutorialProgressRecord>;

export type TutorialPromptKind = "first-time" | "delayed-hint";

export interface RouteTutorialPrompt {
  tutorialId: TutorialId;
  kind: TutorialPromptKind;
}

export function createDefaultTutorialRecord(): TutorialProgressRecord {
  return {
    status: "unseen",
    dismissedAt: null,
    permanentlyMuted: false,
    visitCount: 0,
    lastHintedAt: null,
  };
}

export function createDefaultTutorialState(): TutorialStorageState {
  return {
    "ranking-basics": createDefaultTutorialRecord(),
    "endless-mode": createDefaultTutorialRecord(),
    "settings-guide": createDefaultTutorialRecord(),
    "constellation-guide": createDefaultTutorialRecord(),
  };
}

function isTutorialStatus(value: unknown): value is TutorialStatus {
  return value === "unseen" || value === "dismissed" || value === "completed";
}

function sanitizeNullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function sanitizeRecord(raw: unknown): TutorialProgressRecord {
  if (!raw || typeof raw !== "object") {
    return createDefaultTutorialRecord();
  }
  const candidate = raw as Record<string, unknown>;
  const status = isTutorialStatus(candidate.status) ? candidate.status : "unseen";
  const dismissedAt = sanitizeNullableNumber(candidate.dismissedAt);
  const permanentlyMuted = candidate.permanentlyMuted === true;
  const visitCount =
    typeof candidate.visitCount === "number" &&
    Number.isFinite(candidate.visitCount) &&
    candidate.visitCount >= 0
      ? Math.floor(candidate.visitCount)
      : 0;
  const lastHintedAt = sanitizeNullableNumber(candidate.lastHintedAt);

  return {
    status,
    dismissedAt,
    permanentlyMuted,
    visitCount,
    lastHintedAt,
  };
}

export function parseTutorialState(raw: string | null): TutorialStorageState {
  const defaults = createDefaultTutorialState();
  if (!raw) {
    return defaults;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") {
      return defaults;
    }
    const obj = parsed as Record<string, unknown>;
    return {
      "ranking-basics": sanitizeRecord(obj["ranking-basics"]),
      "endless-mode": sanitizeRecord(obj["endless-mode"]),
      "settings-guide": sanitizeRecord(obj["settings-guide"]),
      "constellation-guide": sanitizeRecord(obj["constellation-guide"]),
    };
  } catch {
    return defaults;
  }
}

export function serializeTutorialState(state: TutorialStorageState): string {
  return JSON.stringify(state);
}

/**
 * Show the polite first-time prompt when the user has never started/dismissed
 * this tutorial and has not permanently muted it.
 */
export function shouldShowFirstTimePrompt(record: TutorialProgressRecord): boolean {
  return record.status === "unseen" && !record.permanentlyMuted;
}

/**
 * Show a subtle delayed re-hint when:
 * - The tutorial was dismissed (never completed),
 * - The user has NOT permanently muted it, and
 * - Either `cooldownMs` has elapsed since `dismissedAt`, OR the user has
 *   revisited the route at least `visitThreshold` times since dismissal.
 */
export function shouldShowDelayedHint(
  record: TutorialProgressRecord,
  now: number,
  cooldownMs: number = DEFAULT_HINT_COOLDOWN_MS,
  visitThreshold: number = DEFAULT_HINT_VISIT_THRESHOLD
): boolean {
  if (record.status !== "dismissed" || record.permanentlyMuted) {
    return false;
  }

  const elapsedTrigger =
    record.dismissedAt !== null && now - record.dismissedAt >= Math.max(0, cooldownMs);
  const visitTrigger = record.visitCount >= Math.max(1, visitThreshold);

  return elapsedTrigger || visitTrigger;
}

export function dismissTutorialRecord(
  record: TutorialProgressRecord,
  now: number
): TutorialProgressRecord {
  if (record.status === "completed") {
    return record;
  }
  return {
    ...record,
    status: "dismissed",
    dismissedAt: now,
    visitCount: 0,
    lastHintedAt: record.status === "dismissed" ? now : record.lastHintedAt,
  };
}

export function muteTutorialRecord(
  record: TutorialProgressRecord,
  now: number
): TutorialProgressRecord {
  return {
    ...record,
    status: record.status === "completed" ? "completed" : "dismissed",
    dismissedAt: record.dismissedAt ?? now,
    permanentlyMuted: true,
    visitCount: 0,
  };
}

export function completeTutorialRecord(record: TutorialProgressRecord): TutorialProgressRecord {
  return {
    ...record,
    status: "completed",
    dismissedAt: null,
    visitCount: 0,
  };
}

export function incrementDismissedVisit(record: TutorialProgressRecord): TutorialProgressRecord {
  if (record.status !== "dismissed" || record.permanentlyMuted) {
    return record;
  }
  return {
    ...record,
    visitCount: record.visitCount + 1,
  };
}

export function markHintShown(
  record: TutorialProgressRecord,
  now: number
): TutorialProgressRecord {
  return {
    ...record,
    lastHintedAt: now,
  };
}

export function incrementRouteDismissedVisits(
  state: TutorialStorageState,
  route: TutorialRouteKey
): TutorialStorageState {
  const routeIds = new Set(getTutorialsForRoute(route).map((def) => def.id));
  let changed = false;
  const next: TutorialStorageState = { ...state };

  for (const id of TUTORIAL_IDS) {
    if (!routeIds.has(id)) continue;
    const prevRecord = state[id];
    const updated = incrementDismissedVisit(prevRecord);
    if (updated !== prevRecord) {
      next[id] = updated;
      changed = true;
    }
  }

  return changed ? next : state;
}

export function resetAllTutorialsState(): TutorialStorageState {
  return createDefaultTutorialState();
}

/**
 * Picks at most one discreet prompt or delayed hint to offer on the current route.
 * Prioritizes unseen first-time prompts over delayed re-hints.
 */
export function pickRouteTutorialPrompt(
  route: TutorialRouteKey,
  state: TutorialStorageState,
  now: number,
  cooldownMs: number = DEFAULT_HINT_COOLDOWN_MS,
  visitThreshold: number = DEFAULT_HINT_VISIT_THRESHOLD
): RouteTutorialPrompt | null {
  const candidates = getTutorialsForRoute(route);

  for (const def of candidates) {
    if (shouldShowFirstTimePrompt(state[def.id])) {
      return { tutorialId: def.id, kind: "first-time" };
    }
  }

  for (const def of candidates) {
    if (shouldShowDelayedHint(state[def.id], now, cooldownMs, visitThreshold)) {
      return { tutorialId: def.id, kind: "delayed-hint" };
    }
  }

  return null;
}
