"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Compass,
  Hand,
  Monitor,
  MousePointerClick,
  Smartphone,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  getTutorialById,
  getTutorialSteps,
  type TutorialId,
  type TutorialViewport,
} from "@/lib/tutorials";

interface TutorialOverlayProps {
  tutorialId: TutorialId;
  stepIndex: number;
  awaitingClose: boolean;
  viewport: TutorialViewport;
  onFallbackAdvance: () => void;
  onPrev: () => void;
  onSkip: () => void;
}

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface PopoverPosition {
  top: number;
  left: number;
}

const VIEWPORT_MARGIN = 12;
const SPOTLIGHT_PAD = 6;
const POPOVER_GAP = 12;

function findVisibleTarget(selectors: readonly string[]): HTMLElement | null {
  if (typeof document === "undefined") {
    return null;
  }

  for (const selector of selectors) {
    try {
      const nodes = document.querySelectorAll(selector);
      for (const node of Array.from(nodes)) {
        if (!(node instanceof HTMLElement)) continue;
        const rect = node.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          return node;
        }
      }
    } catch {
      // Ignore invalid selectors defensively
    }
  }

  return null;
}

function isTargetDisabled(el: HTMLElement | null): boolean {
  if (!el) return true;
  if (el instanceof HTMLButtonElement && el.disabled) {
    return true;
  }
  if (el.getAttribute("aria-disabled") === "true") {
    return true;
  }
  return false;
}

function clampSpotlightRect(rect: DOMRect, vw: number, vh: number): SpotlightRect {
  const rawLeft = Math.max(4, rect.left - SPOTLIGHT_PAD);
  const rawTop = Math.max(4, rect.top - SPOTLIGHT_PAD);
  const maxRight = Math.max(rawLeft + 16, vw - 4);
  const maxBottom = Math.max(rawTop + 16, vh - 4);
  const right = Math.min(maxRight, rect.right + SPOTLIGHT_PAD);
  const bottom = Math.min(maxBottom, rect.bottom + SPOTLIGHT_PAD);

  return {
    top: Math.round(rawTop),
    left: Math.round(rawLeft),
    width: Math.max(16, Math.round(right - rawLeft)),
    height: Math.max(16, Math.round(bottom - rawTop)),
  };
}

/**
 * Places the instruction card strictly OUTSIDE the spotlight target when room allows,
 * or pinned to the viewport edge with the most open space so the user can always
 * interact directly with the highlighted feature.
 */
function computePopoverPosition(
  spotlight: SpotlightRect | null,
  cardWidth: number,
  cardHeight: number,
  vw: number,
  vh: number
): PopoverPosition {
  const safeWidth = Math.min(cardWidth, Math.max(200, vw - VIEWPORT_MARGIN * 2));
  const safeHeight = Math.min(cardHeight, Math.max(120, vh - VIEWPORT_MARGIN * 2));

  if (!spotlight) {
    return {
      left: Math.max(VIEWPORT_MARGIN, Math.round((vw - safeWidth) / 2)),
      top: Math.max(VIEWPORT_MARGIN, Math.round((vh - safeHeight) / 2)),
    };
  }

  const targetCenterX = spotlight.left + spotlight.width / 2;
  const clampedLeft = Math.max(
    VIEWPORT_MARGIN,
    Math.min(vw - safeWidth - VIEWPORT_MARGIN, Math.round(targetCenterX - safeWidth / 2))
  );

  const spaceAbove = spotlight.top - VIEWPORT_MARGIN;
  const spaceBelow = vh - (spotlight.top + spotlight.height) - VIEWPORT_MARGIN;

  if (spaceBelow >= safeHeight + POPOVER_GAP) {
    return {
      left: clampedLeft,
      top: Math.round(spotlight.top + spotlight.height + POPOVER_GAP),
    };
  }

  if (spaceAbove >= safeHeight + POPOVER_GAP) {
    return {
      left: clampedLeft,
      top: Math.round(spotlight.top - safeHeight - POPOVER_GAP),
    };
  }

  // When the highlighted target fills most of the viewport (e.g. tall Settings card or cards stage),
  // dock to bottom-right on wide desktop screens (leaving left-column toggles uncovered)
  // or bottom-center on smaller screens (leaving upper interactive controls uncovered).
  if (vw >= 1024) {
    return {
      left: Math.max(VIEWPORT_MARGIN, Math.round(vw - safeWidth - VIEWPORT_MARGIN)),
      top: Math.max(VIEWPORT_MARGIN, Math.round(vh - safeHeight - VIEWPORT_MARGIN)),
    };
  }

  return {
    left: Math.max(VIEWPORT_MARGIN, Math.round((vw - safeWidth) / 2)),
    top: Math.max(VIEWPORT_MARGIN, Math.round(vh - safeHeight - VIEWPORT_MARGIN)),
  };
}

export function TutorialOverlay({
  tutorialId,
  stepIndex,
  awaitingClose,
  viewport,
  onFallbackAdvance,
  onPrev,
  onSkip,
}: TutorialOverlayProps) {
  const definition = useMemo(() => getTutorialById(tutorialId), [tutorialId]);
  const steps = useMemo(
    () => getTutorialSteps(tutorialId, viewport),
    [tutorialId, viewport]
  );
  const safeIndex = Math.max(0, Math.min(stepIndex, Math.max(0, steps.length - 1)));
  const step = steps[safeIndex];

  const cardRef = useRef<HTMLDivElement | null>(null);
  const [spotlight, setSpotlight] = useState<SpotlightRect | null>(null);
  const [targetUnavailable, setTargetUnavailable] = useState(false);
  const [popoverPos, setPopoverPos] = useState<PopoverPosition>({
    top: VIEWPORT_MARGIN,
    left: VIEWPORT_MARGIN,
  });

  // Escape exits the tutorial; all other keys pass straight through to the app!
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onSkip();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onSkip]);

  useLayoutEffect(() => {
    if (!step || awaitingClose) {
      return;
    }

    let rafId = 0;
    let scrolledForStep = false;
    let resizeObserver: ResizeObserver | null = null;
    let observedTarget: HTMLElement | null = null;

    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const target = findVisibleTarget(step.targetSelectors);

      if (target && !scrolledForStep) {
        const initialRect = target.getBoundingClientRect();
        const isOutOfView = initialRect.top < 56 || initialRect.bottom > vh - 56;
        if (isOutOfView && typeof target.scrollIntoView === "function") {
          scrolledForStep = true;
          target.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }

      if (target !== observedTarget) {
        resizeObserver?.disconnect();
        observedTarget = target;
        if (target && typeof ResizeObserver !== "undefined") {
          resizeObserver = new ResizeObserver(() => {
            cancelAnimationFrame(rafId);
            rafId = requestAnimationFrame(measure);
          });
          resizeObserver.observe(target);
        }
      }

      setTargetUnavailable(isTargetDisabled(target));
      const nextSpotlight = target ? clampSpotlightRect(target.getBoundingClientRect(), vw, vh) : null;
      const cardRect = cardRef.current?.getBoundingClientRect();
      const cardWidth = cardRect && cardRect.width > 0 ? cardRect.width : Math.min(340, vw - 24);
      const cardHeight = cardRect && cardRect.height > 0 ? cardRect.height : 190;

      setSpotlight(nextSpotlight);
      setPopoverPos(computePopoverPosition(nextSpotlight, cardWidth, cardHeight, vw, vh));
    };

    const scheduleMeasure = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measure);
    };

    scheduleMeasure();
    const settleTimer = window.setTimeout(scheduleMeasure, 260);

    window.addEventListener("resize", scheduleMeasure);
    window.addEventListener("scroll", scheduleMeasure, true);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
      resizeObserver?.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
      window.removeEventListener("scroll", scheduleMeasure, true);
    };
  }, [awaitingClose, step]);

  if (!definition || !step) {
    return null;
  }

  const isFirst = safeIndex === 0;
  const isLast = safeIndex === steps.length - 1;

  // When the user opened a modal (like Spotlight Details), step aside so they can read & close it!
  if (awaitingClose) {
    return (
      <div
        role="status"
        aria-live="polite"
        data-testid="tutorial-overlay"
        data-tutorial-active={tutorialId}
        data-tutorial-step-index={safeIndex}
        data-tutorial-viewport={viewport}
        data-tutorial-awaiting-close="true"
        className="pointer-events-none fixed inset-x-3 top-3 z-[80] flex justify-center"
      >
        <div
          data-testid="tutorial-step-card"
          className="pointer-events-auto flex max-w-[calc(100vw-24px)] items-center gap-2 rounded-[2px] border-[3px] border-black bg-[#A3E635] px-3 py-2 text-black shadow-[4px_4px_0px_#000000]"
        >
          <Check className="h-4 w-4 shrink-0 stroke-[3]" />
          <span
            data-testid="tutorial-action-prompt"
            className="font-mono text-[11px] font-bold uppercase leading-tight"
          >
            {step.waitForClosePrompt ?? "Close the modal to continue"}
          </span>
          <button
            type="button"
            onClick={onSkip}
            aria-label="Skip tutorial"
            data-testid="tutorial-skip-button"
            className="ml-1 inline-flex h-6 shrink-0 items-center gap-1 rounded-[2px] border-2 border-black bg-white px-2 font-mono text-[10px] font-bold uppercase text-black hover:bg-[#FF2E93] hover:text-white cursor-pointer"
          >
            <X className="h-3 w-3" />
            <span>Skip</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={`${definition.title} — Step ${safeIndex + 1} of ${steps.length}`}
      data-testid="tutorial-overlay"
      data-tutorial-active={tutorialId}
      data-tutorial-step-index={safeIndex}
      data-tutorial-viewport={viewport}
      className="pointer-events-none fixed inset-0 z-[70] overflow-hidden"
    >
      {/* Visual Spotlight Cutout (4 dim panels leave the target 100% interactive!) */}
      {spotlight ? (
        <>
          {/* Top dim band */}
          <div
            aria-hidden="true"
            style={{ top: 0, left: 0, right: 0, height: `${Math.max(0, spotlight.top)}px` }}
            className="pointer-events-none fixed bg-black/55 transition-all duration-150"
          />
          {/* Bottom dim band */}
          <div
            aria-hidden="true"
            style={{
              top: `${spotlight.top + spotlight.height}px`,
              left: 0,
              right: 0,
              bottom: 0,
            }}
            className="pointer-events-none fixed bg-black/55 transition-all duration-150"
          />
          {/* Left dim band */}
          <div
            aria-hidden="true"
            style={{
              top: `${spotlight.top}px`,
              left: 0,
              width: `${Math.max(0, spotlight.left)}px`,
              height: `${spotlight.height}px`,
            }}
            className="pointer-events-none fixed bg-black/55 transition-all duration-150"
          />
          {/* Right dim band */}
          <div
            aria-hidden="true"
            style={{
              top: `${spotlight.top}px`,
              left: `${spotlight.left + spotlight.width}px`,
              right: 0,
              height: `${spotlight.height}px`,
            }}
            className="pointer-events-none fixed bg-black/55 transition-all duration-150"
          />

          {/* Pulsing Neo-Brutalist Spotlight Frame */}
          <div
            aria-hidden="true"
            data-testid="tutorial-spotlight-ring"
            style={{
              top: `${spotlight.top}px`,
              left: `${spotlight.left}px`,
              width: `${spotlight.width}px`,
              height: `${spotlight.height}px`,
            }}
            className="zine-spotlight-pulse pointer-events-none fixed rounded-[2px] border-[3px] border-black transition-all duration-150"
          />
        </>
      ) : (
        <div className="pointer-events-none fixed inset-0 bg-black/55" aria-hidden="true" />
      )}

      {/* Compact Action-Driven Neo-Brutalist Popover Card */}
      <motion.div
        ref={cardRef}
        key={`${tutorialId}-${step.id}`}
        initial={{ opacity: 0, scale: 0.94, y: 6 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.18, ease: "easeOut" }}
        data-testid="tutorial-step-card"
        style={{
          top: `${popoverPos.top}px`,
          left: `${popoverPos.left}px`,
        }}
        className="pointer-events-auto fixed z-[75] w-[min(344px,calc(100vw-24px))] max-w-[calc(100vw-24px)] overflow-hidden rounded-[2px] border-[3px] border-black bg-white shadow-[5px_5px_0px_#000000]"
      >
        {/* Slim Acid Yellow Header */}
        <div className="flex items-center justify-between gap-2 border-b-[3px] border-black bg-[#FFE600] px-2.5 py-1.5 text-black">
          <div className="flex min-w-0 items-center gap-1.5">
            <Compass className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate font-display text-[11px] uppercase tracking-tight">
              {definition.shortTitle}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <span
              data-testid="tutorial-step-counter"
              className="rounded-[2px] border-2 border-black bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black"
            >
              Step {safeIndex + 1} / {steps.length}
            </span>
            <button
              type="button"
              onClick={onSkip}
              aria-label="Skip tutorial"
              data-testid="tutorial-skip-button"
              className="inline-flex h-6 items-center gap-1 rounded-[2px] border-2 border-black bg-[#FF2E93] px-2 font-mono text-[10px] font-bold uppercase text-white shadow-[2px_2px_0px_#000000] transition-transform hover:-translate-x-[1px] hover:-translate-y-[1px] cursor-pointer"
            >
              <X className="h-3 w-3" />
              <span>Skip</span>
            </button>
          </div>
        </div>

        {/* Step Instruction */}
        <div className="space-y-2 p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant="secondary"
              data-testid="tutorial-viewport-badge"
              className="gap-1 text-[10px]"
            >
              {viewport === "mobile" ? (
                <>
                  <Smartphone className="h-3 w-3" />
                  Mobile Controls
                </>
              ) : (
                <>
                  <Monitor className="h-3 w-3" />
                  Desktop Controls
                </>
              )}
            </Badge>
            {step.badge ? (
              <Badge variant="outline" className="text-[10px]">
                {step.badge}
              </Badge>
            ) : null}
          </div>

          <h2
            data-testid="tutorial-step-title"
            className="font-display text-sm uppercase leading-snug tracking-tight text-black sm:text-base"
          >
            {step.title}
          </h2>

          <p
            data-testid="tutorial-step-body"
            className="text-xs font-medium leading-relaxed text-[#27272A]"
          >
            {step.body}
          </p>

          {/* Interactive Action Callout — progresses automatically when user interacts! */}
          <div
            data-testid="tutorial-action-prompt"
            className="flex items-center gap-2 rounded-[2px] border-2 border-black bg-[#A3E635] px-2.5 py-1.5 font-mono text-[11px] font-bold text-black shadow-[2px_2px_0px_#000000]"
          >
            {viewport === "mobile" ? (
              <Hand className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <MousePointerClick className="h-3.5 w-3.5 shrink-0" />
            )}
            <span className="leading-snug">{step.actionPrompt}</span>
          </div>

          {step.tip ? (
            <p className="font-mono text-[10px] font-bold text-[#3F3F46]">{step.tip}</p>
          ) : null}
        </div>

        {/* Minimal Progress Footer (No Next button — only Back + progress dots, or fallback if disabled) */}
        <div className="flex items-center justify-between gap-2 border-t-2 border-black bg-[#F4F0EA] px-3 py-2">
          {!isFirst ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onPrev}
              data-testid="tutorial-back-button"
              className="h-7 min-h-0 px-2 text-[10px]"
            >
              <ArrowLeft className="h-3 w-3" />
              Back
            </Button>
          ) : (
            <span className="font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
              Interact to advance
            </span>
          )}

          <div className="flex items-center gap-1.5" aria-hidden="true">
            {steps.map((s, idx) => (
              <span
                key={s.id}
                className={`h-2 rounded-[1px] border border-black transition-all ${
                  idx === safeIndex
                    ? "w-4 bg-[#FFE600]"
                    : idx < safeIndex
                      ? "w-2 bg-[#A3E635]"
                      : "w-2 bg-white"
                }`}
              />
            ))}
          </div>

          {targetUnavailable ? (
            <Button
              type="button"
              variant="default"
              size="sm"
              onClick={onFallbackAdvance}
              data-testid="tutorial-fallback-continue"
              className="h-7 min-h-0 px-2 text-[10px]"
            >
              {isLast ? "Finish" : "Continue"}
            </Button>
          ) : null}
        </div>
      </motion.div>
    </div>
  );
}
