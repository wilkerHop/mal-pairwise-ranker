import { describe, expect, it } from "vitest";
import {
  getTutorialById,
  getTutorialsForRoute,
  getTutorialSteps,
  isTutorialId,
  matchRouteKey,
  TUTORIAL_DEFINITIONS,
  TUTORIAL_IDS,
} from "./definitions";

describe("tutorial definitions", () => {
  it("defines all four guided tutorials with valid metadata and interactive action triggers", () => {
    expect(TUTORIAL_IDS).toEqual([
      "ranking-basics",
      "endless-mode",
      "settings-guide",
      "constellation-guide",
    ]);
    expect(TUTORIAL_DEFINITIONS).toHaveLength(4);

    for (const def of TUTORIAL_DEFINITIONS) {
      expect(def.title.length).toBeGreaterThan(0);
      expect(def.promptCta.length).toBeGreaterThan(0);
      expect(def.promptCta.length).toBeLessThanOrEqual(28);
      expect(def.description.length).toBeGreaterThan(0);
      expect(def.steps.desktop.length).toBeGreaterThanOrEqual(3);
      expect(def.steps.mobile.length).toBeGreaterThanOrEqual(3);

      for (const step of [...def.steps.desktop, ...def.steps.mobile]) {
        expect(step.id.length).toBeGreaterThan(0);
        expect(step.title.length).toBeGreaterThan(0);
        expect(step.body.length).toBeGreaterThan(0);
        expect(step.actionPrompt.length).toBeGreaterThan(0);
        expect(step.requiredActions.length).toBeGreaterThan(0);
        expect(step.targetSelectors.length).toBeGreaterThan(0);
      }
    }
  });

  it("adapts ranking-basics steps cleanly between desktop (keyboard/click) and mobile (swipe/tap)", () => {
    const desktopSteps = getTutorialSteps("ranking-basics", "desktop");
    const mobileSteps = getTutorialSteps("ranking-basics", "mobile");

    expect(desktopSteps).toHaveLength(4);
    expect(mobileSteps).toHaveLength(4);

    // Desktop mentions arrow keys / click / Z key / bottom-right Details
    expect(desktopSteps[0]?.body).toMatch(/←.*→|arrow/i);
    expect(desktopSteps[0]?.requiredActions).toEqual(["ranking:pick"]);
    expect(desktopSteps[1]?.body).toMatch(/Details|Spotlight/i);
    expect(desktopSteps[1]?.requiredActions).toEqual(["ranking:inspect-open"]);
    expect(desktopSteps[1]?.waitForCloseAction).toBe("ranking:inspect-close");
    expect(desktopSteps[2]?.body).toMatch(/Z/i);
    expect(desktopSteps[2]?.requiredActions).toEqual(["ranking:undo"]);
    expect(desktopSteps[3]?.body).toMatch(/Skip/i);
    expect(desktopSteps[3]?.requiredActions).toEqual(["ranking:skip"]);

    // Mobile mentions Swipe Left/Right, Tap for Spotlight, Swipe Down Undo, Swipe Up Skip
    expect(mobileSteps[0]?.title).toMatch(/Swipe Left or Right/i);
    expect(mobileSteps[0]?.body).toMatch(/Spotlight/i);
    expect(mobileSteps[1]?.title).toMatch(/Tap.*Details/i);
    expect(mobileSteps[2]?.title).toMatch(/Swipe Down/i);
    expect(mobileSteps[3]?.title).toMatch(/Swipe Up/i);
  });

  it("maps routes to the expected tutorials", () => {
    expect(getTutorialsForRoute("sort").map((t) => t.id)).toEqual(["ranking-basics"]);
    expect(getTutorialsForRoute("endless").map((t) => t.id)).toEqual([
      "ranking-basics",
      "endless-mode",
    ]);
    expect(getTutorialsForRoute("settings").map((t) => t.id)).toEqual(["settings-guide"]);
    expect(getTutorialsForRoute("constellation").map((t) => t.id)).toEqual(["constellation-guide"]);
  });

  it("defines desktop and mobile interactive steps for the Constellation Graph tutorial", () => {
    const desktopSteps = getTutorialSteps("constellation-guide", "desktop");
    const mobileSteps = getTutorialSteps("constellation-guide", "mobile");
    expect(desktopSteps).toHaveLength(3);
    expect(mobileSteps).toHaveLength(3);
    expect(desktopSteps[0]?.requiredActions).toEqual(["constellation:navigate"]);
    expect(desktopSteps[1]?.requiredActions).toEqual(["constellation:select-node"]);
    expect(desktopSteps[2]?.requiredActions).toEqual(["constellation:manage-view"]);
    expect(mobileSteps[0]?.title).toMatch(/Pinch|Pan/i);
    expect(mobileSteps[1]?.badge).toMatch(/Slide-Up/i);
  });

  it("emphasizes interactive card customization and live preview in settings-guide", () => {
    const steps = getTutorialSteps("settings-guide", "desktop");
    expect(steps).toHaveLength(3);
    expect(steps[0]?.title).toMatch(/Live Card Preview/i);
    expect(steps[0]?.requiredActions).toEqual(["settings:toggle-card-field"]);
    expect(steps[0]?.body).toMatch(/Native Japanese Title/i);
    expect(steps[0]?.body).toMatch(/Relation Description/i);
    expect(steps[0]?.body).toMatch(/Studios/i);
    expect(steps[0]?.body).toMatch(/Genres/i);
    expect(steps[1]?.requiredActions).toEqual(["settings:script-or-border"]);
    expect(steps[2]?.requiredActions).toEqual(["settings:appearance-or-filter"]);
  });

  it("validates tutorial ids, lookup helpers, and pathname route matching", () => {
    expect(isTutorialId("ranking-basics")).toBe(true);
    expect(isTutorialId("endless-mode")).toBe(true);
    expect(isTutorialId("settings-guide")).toBe(true);
    expect(isTutorialId("constellation-guide")).toBe(true);
    expect(isTutorialId("unknown-tour")).toBe(false);
    expect(isTutorialId(null)).toBe(false);

    expect(getTutorialById("endless-mode")?.launchHref).toBe("/");
    expect(getTutorialById("settings-guide")?.launchHref).toBe("/settings");
    expect(getTutorialById("constellation-guide")?.launchHref).toBe("/constellation");
    expect(getTutorialById("nope")).toBeUndefined();

    expect(matchRouteKey("/")).toBe("endless");
    expect(matchRouteKey("/settings")).toBe("settings");
    expect(matchRouteKey("/collections/abc123/sort")).toBe("sort");
    expect(matchRouteKey("/collections/abc123/sort/")).toBe("sort");
    expect(matchRouteKey("/constellation")).toBe("constellation");
    expect(matchRouteKey("/collections/abc123/constellation")).toBe("constellation");
    expect(matchRouteKey("/collections/abc123")).toBeNull();
    expect(matchRouteKey("/dashboard")).toBeNull();
  });
});
