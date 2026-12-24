"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  completeTutorialRecord,
  createDefaultTutorialState,
  dismissTutorialRecord,
  getTutorialById,
  getTutorialSteps,
  incrementRouteDismissedVisits,
  isTutorialId,
  markHintShown,
  muteTutorialRecord,
  parseTutorialState,
  PENDING_TUTORIAL_STORAGE_KEY,
  resetAllTutorialsState,
  serializeTutorialState,
  TUTORIALS_STORAGE_KEY,
  type TutorialAction,
  type TutorialId,
  type TutorialProgressRecord,
  type TutorialRouteKey,
  type TutorialStorageState,
  type TutorialViewport,
} from "@/lib/tutorials";

const CHANGE_EVENT = "mal-ranker-tutorials-change";
const MOBILE_MEDIA_QUERY = "(max-width: 767px)";

interface ActiveTutorialSnapshot {
  tutorialId: TutorialId | null;
  stepIndex: number;
  sessionId: number;
  awaitingClose: boolean;
  completedToastTitle: string | null;
}

const DEFAULT_STATE: TutorialStorageState = createDefaultTutorialState();
const EMPTY_ACTIVE_SNAPSHOT: ActiveTutorialSnapshot = {
  tutorialId: null,
  stepIndex: 0,
  sessionId: 0,
  awaitingClose: false,
  completedToastTitle: null,
};

let cachedRaw: string | null = null;
let cachedState: TutorialStorageState = DEFAULT_STATE;

let activeSnapshot: ActiveTutorialSnapshot = EMPTY_ACTIVE_SNAPSHOT;
let toastClearTimer: ReturnType<typeof setTimeout> | null = null;
const activeListeners = new Set<() => void>();

function notifyActiveListeners(): void {
  for (const listener of activeListeners) {
    listener();
  }
}

function readTutorialState(): TutorialStorageState {
  if (typeof window === "undefined") {
    return DEFAULT_STATE;
  }

  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(TUTORIALS_STORAGE_KEY);
  } catch {
    return DEFAULT_STATE;
  }

  if (cachedRaw === raw) {
    return cachedState;
  }

  cachedRaw = raw;
  cachedState = parseTutorialState(raw);
  return cachedState;
}

function writeTutorialState(next: TutorialStorageState): void {
  if (typeof window === "undefined") {
    return;
  }
  const serialized = serializeTutorialState(next);
  try {
    window.localStorage.setItem(TUTORIALS_STORAGE_KEY, serialized);
  } catch {
    // Ignore storage quota or private mode errors gracefully
  }
  cachedRaw = serialized;
  cachedState = next;
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribeTutorialState(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handler = () => callback();
  window.addEventListener("storage", handler);
  window.addEventListener(CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(CHANGE_EVENT, handler);
  };
}

function subscribeActiveTutorial(callback: () => void): () => void {
  activeListeners.add(callback);
  return () => {
    activeListeners.delete(callback);
  };
}

function getActiveTutorialSnapshot(): ActiveTutorialSnapshot {
  return activeSnapshot;
}

function subscribeViewport(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia(MOBILE_MEDIA_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getViewportSnapshot(): TutorialViewport {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "desktop";
  }
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches ? "mobile" : "desktop";
}

function getServerViewportSnapshot(): TutorialViewport {
  return "desktop";
}

function emptySubscribe(): () => void {
  return () => {};
}

function completeAndFinishActiveTutorial(tutorialId: TutorialId): void {
  const current = readTutorialState();
  writeTutorialState({
    ...current,
    [tutorialId]: completeTutorialRecord(current[tutorialId]),
  });

  const title = getTutorialById(tutorialId)?.shortTitle ?? "Tour";
  if (toastClearTimer) {
    clearTimeout(toastClearTimer);
  }
  activeSnapshot = {
    tutorialId: null,
    stepIndex: 0,
    sessionId: activeSnapshot.sessionId,
    awaitingClose: false,
    completedToastTitle: title,
  };
  notifyActiveListeners();

  toastClearTimer = setTimeout(() => {
    toastClearTimer = null;
    if (activeSnapshot.completedToastTitle !== null) {
      activeSnapshot = { ...activeSnapshot, completedToastTitle: null };
      notifyActiveListeners();
    }
  }, 2400);
}

function advanceActiveStep(): void {
  const currentId = activeSnapshot.tutorialId;
  if (!currentId) {
    return;
  }
  const steps = getTutorialSteps(currentId, getViewportSnapshot());
  if (activeSnapshot.stepIndex + 1 >= steps.length) {
    completeAndFinishActiveTutorial(currentId);
    return;
  }
  activeSnapshot = {
    tutorialId: currentId,
    stepIndex: activeSnapshot.stepIndex + 1,
    sessionId: activeSnapshot.sessionId,
    awaitingClose: false,
    completedToastTitle: null,
  };
  notifyActiveListeners();
}

export function launchTutorial(id: TutorialId): void {
  if (toastClearTimer) {
    clearTimeout(toastClearTimer);
    toastClearTimer = null;
  }
  activeSnapshot = {
    tutorialId: id,
    stepIndex: 0,
    sessionId: activeSnapshot.sessionId + 1,
    awaitingClose: false,
    completedToastTitle: null,
  };
  notifyActiveListeners();
}

export function closeActiveTutorial(): void {
  if (activeSnapshot.tutorialId === null && activeSnapshot.completedToastTitle === null) {
    return;
  }
  activeSnapshot = {
    ...activeSnapshot,
    tutorialId: null,
    stepIndex: 0,
    awaitingClose: false,
  };
  notifyActiveListeners();
}

/**
 * Notify the active guided tutorial that the user performed a real UI interaction.
 * If it matches the current step's required interaction, the tutorial automatically
 * progresses (or completes on the final step).
 */
export function emitTutorialAction(action: TutorialAction): void {
  const currentId = activeSnapshot.tutorialId;
  if (!currentId) {
    return;
  }
  const steps = getTutorialSteps(currentId, getViewportSnapshot());
  const step = steps[activeSnapshot.stepIndex];
  if (!step) {
    return;
  }

  if (activeSnapshot.awaitingClose) {
    if (action === step.waitForCloseAction || action === "ranking:pick") {
      advanceActiveStep();
    }
    return;
  }

  if (!step.requiredActions.includes(action)) {
    return;
  }

  if (step.waitForCloseAction) {
    activeSnapshot = {
      ...activeSnapshot,
      awaitingClose: true,
    };
    notifyActiveListeners();
    return;
  }

  advanceActiveStep();
}

export function setPendingTutorialLaunch(id: TutorialId): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.sessionStorage.setItem(PENDING_TUTORIAL_STORAGE_KEY, id);
  } catch {
    // Ignore sessionStorage restrictions
  }
}

export function consumePendingTutorialLaunch(): TutorialId | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = params.get("tutorial");
    if (isTutorialId(fromQuery)) {
      params.delete("tutorial");
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
      window.history.replaceState(window.history.state, "", nextUrl);
      try {
        window.sessionStorage.removeItem(PENDING_TUTORIAL_STORAGE_KEY);
      } catch {
        // ignore
      }
      return fromQuery;
    }
  } catch {
    // ignore URL parsing errors
  }

  try {
    const fromSession = window.sessionStorage.getItem(PENDING_TUTORIAL_STORAGE_KEY);
    if (isTutorialId(fromSession)) {
      window.sessionStorage.removeItem(PENDING_TUTORIAL_STORAGE_KEY);
      return fromSession;
    }
  } catch {
    // ignore sessionStorage restrictions
  }

  return null;
}

export function useTutorials() {
  const state = useSyncExternalStore<TutorialStorageState>(
    subscribeTutorialState,
    readTutorialState,
    () => DEFAULT_STATE
  );

  const active = useSyncExternalStore<ActiveTutorialSnapshot>(
    subscribeActiveTutorial,
    getActiveTutorialSnapshot,
    () => EMPTY_ACTIVE_SNAPSHOT
  );

  const viewport = useSyncExternalStore<TutorialViewport>(
    subscribeViewport,
    getViewportSnapshot,
    getServerViewportSnapshot
  );

  const hydrated = useSyncExternalStore<boolean>(
    emptySubscribe,
    () => true,
    () => false
  );

  const updateState = useCallback(
    (updater: (prev: TutorialStorageState) => TutorialStorageState) => {
      const current = readTutorialState();
      const next = updater(current);
      if (next !== current) {
        writeTutorialState(next);
      }
    },
    []
  );

  const startTutorial = useCallback((id: TutorialId) => {
    launchTutorial(id);
  }, []);

  const dismissTutorial = useCallback(
    (id: TutorialId) => {
      const now = Date.now();
      updateState((prev) => ({
        ...prev,
        [id]: dismissTutorialRecord(prev[id], now),
      }));
    },
    [updateState]
  );

  const muteTutorial = useCallback(
    (id: TutorialId) => {
      const now = Date.now();
      updateState((prev) => ({
        ...prev,
        [id]: muteTutorialRecord(prev[id], now),
      }));
    },
    [updateState]
  );

  const completeTutorial = useCallback(
    (id: TutorialId) => {
      updateState((prev) => ({
        ...prev,
        [id]: completeTutorialRecord(prev[id]),
      }));
    },
    [updateState]
  );

  const recordHintShown = useCallback(
    (id: TutorialId) => {
      const now = Date.now();
      updateState((prev) => ({
        ...prev,
        [id]: markHintShown(prev[id], now),
      }));
    },
    [updateState]
  );

  const recordRouteVisit = useCallback(
    (route: TutorialRouteKey) => {
      updateState((prev) => incrementRouteDismissedVisits(prev, route));
    },
    [updateState]
  );

  const resetTutorialPrompts = useCallback(() => {
    closeActiveTutorial();
    writeTutorialState(resetAllTutorialsState());
  }, []);

  const advanceFallbackStep = useCallback(() => {
    advanceActiveStep();
  }, []);

  const prevStep = useCallback(() => {
    const currentId = activeSnapshot.tutorialId;
    if (!currentId || activeSnapshot.stepIndex <= 0) {
      return;
    }
    activeSnapshot = {
      tutorialId: currentId,
      stepIndex: activeSnapshot.stepIndex - 1,
      sessionId: activeSnapshot.sessionId,
      awaitingClose: false,
      completedToastTitle: null,
    };
    notifyActiveListeners();
  }, []);

  const skipActiveTutorial = useCallback(() => {
    const currentId = activeSnapshot.tutorialId;
    if (!currentId) {
      return;
    }
    dismissTutorial(currentId);
    closeActiveTutorial();
  }, [dismissTutorial]);

  const getRecord = useCallback(
    (id: TutorialId): TutorialProgressRecord => state[id],
    [state]
  );

  return {
    state,
    hydrated,
    viewport,
    activeTutorialId: active.tutorialId,
    activeStepIndex: active.stepIndex,
    activeSessionId: active.sessionId,
    awaitingClose: active.awaitingClose,
    completedToastTitle: active.completedToastTitle,
    startTutorial,
    advanceFallbackStep,
    prevStep,
    skipActiveTutorial,
    closeActiveTutorial,
    dismissTutorial,
    muteTutorial,
    completeTutorial,
    recordHintShown,
    recordRouteVisit,
    resetTutorialPrompts,
    getRecord,
  };
}
