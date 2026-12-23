"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Compass, HelpCircle, Play, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  consumePendingTutorialLaunch,
  useTutorials,
} from "@/hooks/use-tutorials";
import {
  getTutorialById,
  pickRouteTutorialPrompt,
  type TutorialRouteKey,
} from "@/lib/tutorials";
import { TutorialOverlay } from "./tutorial-overlay";

interface RouteTutorialControllerProps {
  route: TutorialRouteKey;
}

const MOBILE_DOCK_POSITION: Record<TutorialRouteKey, string> = {
  endless: "inset-x-2 bottom-[114px]",
  sort: "inset-x-2 bottom-[64px]",
  settings: "inset-x-3 bottom-[64px]",
};

const MOBILE_HINT_POSITION: Record<TutorialRouteKey, string> = {
  endless: "right-2 bottom-[116px]",
  sort: "right-2 bottom-[66px]",
  settings: "right-3 bottom-[66px]",
};

export function RouteTutorialController({ route }: RouteTutorialControllerProps) {
  const {
    state,
    hydrated,
    viewport,
    activeTutorialId,
    activeStepIndex,
    startTutorial,
    nextStep,
    prevStep,
    skipActiveTutorial,
    dismissTutorial,
    muteTutorial,
    recordHintShown,
    recordRouteVisit,
  } = useTutorials();

  const [mountNow] = useState<number>(() => Date.now());
  const [sessionSuppressed, setSessionSuppressed] = useState(false);
  const visitedRouteRef = useRef<TutorialRouteKey | null>(null);
  const hintedIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!hydrated) {
      return;
    }

    const pendingId = consumePendingTutorialLaunch();
    if (pendingId) {
      const def = getTutorialById(pendingId);
      if (def && def.triggerRoutes.includes(route)) {
        visitedRouteRef.current = route;
        startTutorial(pendingId);
        return;
      }
    }

    if (visitedRouteRef.current !== route) {
      visitedRouteRef.current = route;
      recordRouteVisit(route);
    }
  }, [hydrated, recordRouteVisit, route, startTutorial]);

  const prompt = useMemo(() => {
    if (!hydrated || activeTutorialId !== null || sessionSuppressed) {
      return null;
    }
    return pickRouteTutorialPrompt(route, state, mountNow);
  }, [activeTutorialId, hydrated, mountNow, route, sessionSuppressed, state]);

  const promptDef = prompt ? getTutorialById(prompt.tutorialId) : undefined;

  useEffect(() => {
    if (!prompt || prompt.kind !== "delayed-hint") {
      return;
    }
    const hintKey = `${route}:${prompt.tutorialId}`;
    if (hintedIdRef.current !== hintKey) {
      hintedIdRef.current = hintKey;
      recordHintShown(prompt.tutorialId);
    }
  }, [prompt, recordHintShown, route]);

  if (!hydrated) {
    return null;
  }

  return (
    <>
      {activeTutorialId ? (
        <TutorialOverlay
          tutorialId={activeTutorialId}
          stepIndex={activeStepIndex}
          viewport={viewport}
          onNext={nextStep}
          onPrev={prevStep}
          onSkip={() => {
            setSessionSuppressed(true);
            skipActiveTutorial();
          }}
        />
      ) : null}

      {!activeTutorialId && prompt && promptDef && prompt.kind === "first-time" ? (
        <aside
          aria-label={`Guided tutorial prompt: ${promptDef.title}`}
          className={`pointer-events-none fixed z-40 ${MOBILE_DOCK_POSITION[route]} md:static md:z-auto md:mt-3 md:flex md:w-full md:justify-end`}
        >
          <div
            data-testid="tutorial-prompt-banner"
            data-tutorial-id={promptDef.id}
            className="pointer-events-auto mx-auto w-full max-w-[calc(100vw-16px)] overflow-hidden rounded-[2px] border-[3px] border-black bg-white shadow-[4px_4px_0px_#000000] md:mx-0 md:w-[320px] md:max-w-[320px]"
          >
            <div className="flex items-center justify-between gap-2 border-b-2 border-black bg-[#FFE600] px-2.5 py-1 text-black">
              <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-tight">
                <Compass className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Quick Guide • {promptDef.shortTitle}</span>
              </span>
              <button
                type="button"
                aria-label="Dismiss tutorial prompt"
                onClick={() => {
                  setSessionSuppressed(true);
                  dismissTutorial(promptDef.id);
                }}
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] border border-black bg-white text-black hover:bg-[#00F0FF] cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>

            <div className="flex flex-col gap-1.5 px-2.5 py-2">
              <p className="hidden text-[11px] font-medium leading-snug text-[#27272A] md:block">
                {promptDef.description}
              </p>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  onClick={() => {
                    setSessionSuppressed(true);
                    startTutorial(promptDef.id);
                  }}
                  data-testid="tutorial-prompt-start"
                  className="h-7 px-2.5 text-[10px]"
                >
                  <Play className="h-3 w-3" />
                  Start Tour
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSessionSuppressed(true);
                    dismissTutorial(promptDef.id);
                  }}
                  data-testid="tutorial-prompt-later"
                  className="h-7 px-2 text-[10px]"
                >
                  Maybe Later
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setSessionSuppressed(true);
                    muteTutorial(promptDef.id);
                  }}
                  data-testid="tutorial-prompt-mute"
                  className="ml-auto font-mono text-[10px] font-bold uppercase text-[#3F3F46] underline decoration-1 underline-offset-2 hover:text-black cursor-pointer"
                >
                  Don&apos;t ask again
                </button>
              </div>
            </div>
          </div>
        </aside>
      ) : null}

      {!activeTutorialId && prompt && promptDef && prompt.kind === "delayed-hint" ? (
        <aside
          aria-label={`Subtle tutorial hint: ${promptDef.title}`}
          className={`pointer-events-none fixed z-40 ${MOBILE_HINT_POSITION[route]} md:static md:z-auto md:mt-3 md:flex md:w-full md:justify-end`}
        >
          <div
            data-testid="tutorial-hint-pill"
            data-tutorial-id={promptDef.id}
            className="pointer-events-auto inline-flex max-w-[calc(100vw-16px)] items-center gap-1 rounded-[2px] border-2 border-black bg-[#00F0FF] px-2 py-1 text-black shadow-[3px_3px_0px_#000000]"
          >
            <button
              type="button"
              onClick={() => {
                setSessionSuppressed(true);
                startTutorial(promptDef.id);
              }}
              data-testid="tutorial-hint-start"
              className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-black hover:underline cursor-pointer"
            >
              <HelpCircle className="h-3.5 w-3.5 shrink-0" />
              <span>? Tour: {promptDef.shortTitle}</span>
            </button>
            <button
              type="button"
              aria-label="Dismiss quick tour hint"
              onClick={() => {
                setSessionSuppressed(true);
                dismissTutorial(promptDef.id);
              }}
              data-testid="tutorial-hint-dismiss"
              className="ml-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] border border-black bg-white text-black hover:bg-[#FFE600] cursor-pointer"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </aside>
      ) : null}
    </>
  );
}
