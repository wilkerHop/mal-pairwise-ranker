"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Compass, HelpCircle, Play, Sparkles, X } from "lucide-react";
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

const MOBILE_FIXED_OFFSET: Record<TutorialRouteKey, string> = {
  endless: "bottom-[116px]",
  sort: "bottom-[66px]",
  settings: "bottom-[66px]",
  constellation: "bottom-[66px]",
};

export function RouteTutorialController({ route }: RouteTutorialControllerProps) {
  const {
    state,
    hydrated,
    viewport,
    activeTutorialId,
    activeStepIndex,
    awaitingClose,
    completedToastTitle,
    startTutorial,
    advanceFallbackStep,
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
          awaitingClose={awaitingClose}
          viewport={viewport}
          onFallbackAdvance={advanceFallbackStep}
          onPrev={prevStep}
          onSkip={() => {
            setSessionSuppressed(true);
            skipActiveTutorial();
          }}
        />
      ) : null}

      {/* Celebratory slim completion toast */}
      <AnimatePresence>
        {completedToastTitle ? (
          <div className="pointer-events-none fixed inset-x-3 top-16 z-50 flex justify-center md:top-16">
            <motion.div
              key={completedToastTitle}
              initial={{ opacity: 0, y: -14, scale: 0.9, rotate: -2 }}
              animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, y: -10, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 460, damping: 24 }}
              data-testid="tutorial-complete-toast"
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-[2px] border-[3px] border-black bg-[#A3E635] px-3 py-1.5 font-mono text-xs font-bold uppercase text-black shadow-[4px_4px_0px_#000000]"
            >
              <Check className="h-4 w-4 shrink-0 stroke-[3]" />
              <span>{completedToastTitle} complete!</span>
            </motion.div>
          </div>
        ) : null}
      </AnimatePresence>

      {/* Fixed, Slim, Quirky Hovering First-Time Prompt */}
      <AnimatePresence>
        {!activeTutorialId && prompt && promptDef && prompt.kind === "first-time" ? (
          <aside
            aria-label={`Guided tutorial prompt: ${promptDef.title}`}
            className={`pointer-events-none fixed inset-x-3 z-40 flex justify-center ${MOBILE_FIXED_OFFSET[route]} md:inset-x-auto md:bottom-3 md:left-1/2 md:-translate-x-1/2`}
          >
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.9, rotate: -3 }}
              animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, y: 14, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 430, damping: 20 }}
              className="relative max-w-[calc(100vw-24px)]"
            >
              {/* Quirky animated Neo-Brutalist neon backing sticker (keeps buttons stationary!) */}
              <div
                aria-hidden="true"
                className="zine-prompt-quirky-plate pointer-events-none absolute inset-0 rounded-[2px] border-2 border-black bg-[#FFE600]"
              />

              {/* Slim, to-the-point single-row floating bar */}
              <div
                data-testid="tutorial-prompt-banner"
                data-tutorial-id={promptDef.id}
                className="pointer-events-auto relative flex max-w-[calc(100vw-24px)] items-center gap-1.5 rounded-[2px] border-[3px] border-black bg-white px-2 py-1.5 text-black shadow-[3px_3px_0px_#000000] sm:gap-2 sm:px-2.5"
              >
                <span
                  aria-hidden="true"
                  className="zine-prompt-quirky-icon flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-[#FFE600] text-black"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                </span>

                <span className="truncate font-mono text-[10px] font-bold uppercase tracking-tight text-black sm:text-[11px]">
                  {promptDef.promptCta}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    setSessionSuppressed(true);
                    startTutorial(promptDef.id);
                  }}
                  data-testid="tutorial-prompt-start"
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[2px] border-2 border-black bg-[#FFE600] px-2 font-mono text-[10px] font-bold uppercase text-black shadow-[2px_2px_0px_#000000] transition-transform hover:-translate-x-[1px] hover:-translate-y-[1px] cursor-pointer"
                >
                  <Play className="h-3 w-3" />
                  <span>Tour</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSessionSuppressed(true);
                    dismissTutorial(promptDef.id);
                  }}
                  data-testid="tutorial-prompt-later"
                  className="inline-flex h-7 shrink-0 items-center rounded-[2px] border-2 border-black bg-[#F4F0EA] px-1.5 font-mono text-[10px] font-bold uppercase text-black hover:bg-[#00F0FF] cursor-pointer"
                >
                  Later
                </button>

                <button
                  type="button"
                  title="Don't ask again"
                  aria-label="Don't ask again"
                  onClick={() => {
                    setSessionSuppressed(true);
                    muteTutorial(promptDef.id);
                  }}
                  data-testid="tutorial-prompt-mute"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-white text-[#3F3F46] hover:bg-[#FF2E93] hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </motion.div>
          </aside>
        ) : null}
      </AnimatePresence>

      {/* Fixed, Ultra-Slim Quirky Delayed Re-Hint Pill */}
      <AnimatePresence>
        {!activeTutorialId && prompt && promptDef && prompt.kind === "delayed-hint" ? (
          <aside
            aria-label={`Subtle tutorial hint: ${promptDef.title}`}
            className={`pointer-events-none fixed inset-x-3 z-40 flex justify-center ${MOBILE_FIXED_OFFSET[route]} md:inset-x-auto md:bottom-3 md:left-1/2 md:-translate-x-1/2`}
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.9, rotate: 2 }}
              animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
              exit={{ opacity: 0, y: 12, scale: 0.94 }}
              transition={{ type: "spring", stiffness: 450, damping: 22 }}
              className="relative max-w-[calc(100vw-24px)]"
            >
              <div
                aria-hidden="true"
                className="zine-prompt-quirky-plate pointer-events-none absolute inset-0 rounded-[2px] border-2 border-black bg-[#FFE600]"
              />
              <div
                data-testid="tutorial-hint-pill"
                data-tutorial-id={promptDef.id}
                className="pointer-events-auto relative inline-flex max-w-[calc(100vw-24px)] items-center gap-1.5 rounded-[2px] border-2 border-black bg-[#00F0FF] px-2.5 py-1 text-black shadow-[3px_3px_0px_#000000]"
              >
                <span
                  aria-hidden="true"
                  className="zine-prompt-quirky-icon inline-flex shrink-0 items-center text-black"
                >
                  <Compass className="h-3.5 w-3.5" />
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSessionSuppressed(true);
                    startTutorial(promptDef.id);
                  }}
                  data-testid="tutorial-hint-start"
                  className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase text-black hover:underline cursor-pointer"
                >
                  <HelpCircle className="h-3 w-3 shrink-0" />
                  <span>{promptDef.shortTitle}</span>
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
            </motion.div>
          </aside>
        ) : null}
      </AnimatePresence>
    </>
  );
}
