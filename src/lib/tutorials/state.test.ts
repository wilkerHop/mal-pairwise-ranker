import { describe, expect, it } from "vitest";
import {
  completeTutorialRecord,
  createDefaultTutorialRecord,
  createDefaultTutorialState,
  DEFAULT_HINT_COOLDOWN_MS,
  DEFAULT_HINT_VISIT_THRESHOLD,
  dismissTutorialRecord,
  incrementDismissedVisit,
  incrementRouteDismissedVisits,
  markHintShown,
  muteTutorialRecord,
  parseTutorialState,
  pickRouteTutorialPrompt,
  resetAllTutorialsState,
  serializeTutorialState,
  shouldShowDelayedHint,
  shouldShowFirstTimePrompt,
} from "./state";

describe("tutorial persistence & prompt scheduling state", () => {
  it("shows first-time prompt only when unseen and not permanently muted", () => {
    const unseen = createDefaultTutorialRecord();
    expect(shouldShowFirstTimePrompt(unseen)).toBe(true);

    const muted = muteTutorialRecord(unseen, 1_000);
    expect(shouldShowFirstTimePrompt(muted)).toBe(false);

    const dismissed = dismissTutorialRecord(unseen, 1_000);
    expect(shouldShowFirstTimePrompt(dismissed)).toBe(false);

    const completed = completeTutorialRecord(unseen);
    expect(shouldShowFirstTimePrompt(completed)).toBe(false);
  });

  it("triggers delayed re-hint after cooldown elapsed when dismissed and unmuted", () => {
    const t0 = 1_700_000_000_000;
    const dismissed = dismissTutorialRecord(createDefaultTutorialRecord(), t0);

    // Too soon and not enough visits
    expect(shouldShowDelayedHint(dismissed, t0 + 1_000, DEFAULT_HINT_COOLDOWN_MS)).toBe(false);
    expect(
      shouldShowDelayedHint(dismissed, t0 + DEFAULT_HINT_COOLDOWN_MS - 1, DEFAULT_HINT_COOLDOWN_MS)
    ).toBe(false);

    // Cooldown reached
    expect(
      shouldShowDelayedHint(dismissed, t0 + DEFAULT_HINT_COOLDOWN_MS, DEFAULT_HINT_COOLDOWN_MS)
    ).toBe(true);
    expect(
      shouldShowDelayedHint(
        dismissed,
        t0 + DEFAULT_HINT_COOLDOWN_MS + 60_000,
        DEFAULT_HINT_COOLDOWN_MS
      )
    ).toBe(true);
  });

  it("triggers delayed re-hint after 3+ visits since dismissal even before cooldown expires", () => {
    const t0 = 1_700_000_000_000;
    let record = dismissTutorialRecord(createDefaultTutorialRecord(), t0);

    expect(record.visitCount).toBe(0);
    record = incrementDismissedVisit(record);
    expect(shouldShowDelayedHint(record, t0 + 1_000)).toBe(false);

    record = incrementDismissedVisit(record);
    expect(shouldShowDelayedHint(record, t0 + 2_000)).toBe(false);

    record = incrementDismissedVisit(record);
    expect(record.visitCount).toBe(DEFAULT_HINT_VISIT_THRESHOLD);
    expect(shouldShowDelayedHint(record, t0 + 3_000)).toBe(true);
  });

  it("never shows delayed hints when completed, unseen, or permanently muted", () => {
    const t0 = 1_700_000_000_000;
    const later = t0 + DEFAULT_HINT_COOLDOWN_MS * 10;

    const unseen = createDefaultTutorialRecord();
    expect(shouldShowDelayedHint(unseen, later)).toBe(false);

    const completed = completeTutorialRecord(dismissTutorialRecord(unseen, t0));
    expect(completed.status).toBe("completed");
    expect(completed.dismissedAt).toBeNull();
    expect(completed.visitCount).toBe(0);
    expect(shouldShowDelayedHint(completed, later)).toBe(false);

    const muted = muteTutorialRecord(dismissTutorialRecord(unseen, t0), t0);
    expect(muted.permanentlyMuted).toBe(true);
    expect(shouldShowDelayedHint(muted, later)).toBe(false);
    expect(incrementDismissedVisit(muted)).toBe(muted);
  });

  it("preserves completed status if dismissed or muted after completion", () => {
    const completed = completeTutorialRecord(createDefaultTutorialRecord());
    const afterDismiss = dismissTutorialRecord(completed, 5_000);
    expect(afterDismiss.status).toBe("completed");

    const afterMute = muteTutorialRecord(completed, 5_000);
    expect(afterMute.status).toBe("completed");
    expect(afterMute.permanentlyMuted).toBe(true);
  });

  it("resets dismissal cooldown and visit count when dismissing an already-dismissed hint", () => {
    const t0 = 1_700_000_000_000;
    const t1 = t0 + DEFAULT_HINT_COOLDOWN_MS + 5_000;
    let record = dismissTutorialRecord(createDefaultTutorialRecord(), t0);
    record = incrementDismissedVisit(incrementDismissedVisit(incrementDismissedVisit(record)));
    record = markHintShown(record, t1);
    expect(record.lastHintedAt).toBe(t1);

    const redismissed = dismissTutorialRecord(record, t1 + 100);
    expect(redismissed.status).toBe("dismissed");
    expect(redismissed.dismissedAt).toBe(t1 + 100);
    expect(redismissed.visitCount).toBe(0);
    expect(shouldShowDelayedHint(redismissed, t1 + 200)).toBe(false);
  });

  it("serializes, parses defensively, and resets state cleanly", () => {
    const t0 = 1_700_000_000_000;
    const state = createDefaultTutorialState();
    state["ranking-basics"] = completeTutorialRecord(state["ranking-basics"]);
    state["endless-mode"] = dismissTutorialRecord(state["endless-mode"], t0);
    state["settings-guide"] = muteTutorialRecord(state["settings-guide"], t0);

    const roundTrip = parseTutorialState(serializeTutorialState(state));
    expect(roundTrip).toEqual(state);

    // Corrupted / partial JSON falls back safely without throwing
    expect(parseTutorialState(null)).toEqual(createDefaultTutorialState());
    expect(parseTutorialState("not-json{")).toEqual(createDefaultTutorialState());
    expect(
      parseTutorialState(
        JSON.stringify({
          "ranking-basics": { status: "bogus", visitCount: -5, permanentlyMuted: "yes" },
        })
      )["ranking-basics"]
    ).toEqual(createDefaultTutorialRecord());

    const reset = resetAllTutorialsState();
    expect(reset).toEqual(createDefaultTutorialState());
  });

  it("picks route prompt prioritizing unseen over delayed hints and increments only matching route visits", () => {
    const t0 = 1_700_000_000_000;
    let state = createDefaultTutorialState();

    // First visit to endless offers ranking-basics first-time prompt
    expect(pickRouteTutorialPrompt("endless", state, t0)).toEqual({
      tutorialId: "ranking-basics",
      kind: "first-time",
    });

    // After dismissing ranking-basics, unseen endless-mode becomes next candidate
    state["ranking-basics"] = dismissTutorialRecord(state["ranking-basics"], t0);
    expect(pickRouteTutorialPrompt("endless", state, t0)).toEqual({
      tutorialId: "endless-mode",
      kind: "first-time",
    });

    // Dismiss endless-mode too -> no prompt right away
    state["endless-mode"] = dismissTutorialRecord(state["endless-mode"], t0);
    expect(pickRouteTutorialPrompt("endless", state, t0 + 500)).toBeNull();

    // Revisiting endless 3 times increments dismissed visits on endless tutorials only
    state = incrementRouteDismissedVisits(state, "endless");
    state = incrementRouteDismissedVisits(state, "endless");
    state = incrementRouteDismissedVisits(state, "endless");
    expect(state["ranking-basics"].visitCount).toBe(3);
    expect(state["endless-mode"].visitCount).toBe(3);
    expect(state["settings-guide"].visitCount).toBe(0);

    // Delayed hint triggers now!
    expect(pickRouteTutorialPrompt("endless", state, t0 + 1_000)).toEqual({
      tutorialId: "ranking-basics",
      kind: "delayed-hint",
    });

    // Settings and Constellation routes still have their own unseen first-time prompts
    expect(pickRouteTutorialPrompt("settings", state, t0 + 1_000)).toEqual({
      tutorialId: "settings-guide",
      kind: "first-time",
    });
    expect(pickRouteTutorialPrompt("constellation", state, t0 + 1_000)).toEqual({
      tutorialId: "constellation-guide",
      kind: "first-time",
    });
  });
});
