"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Compass, Monitor, Smartphone, X } from "lucide-react";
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
  viewport: TutorialViewport;
  onNext: () => void;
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
  centered: boolean;
}

const VIEWPORT_MARGIN = 12;
const SPOTLIGHT_PAD = 6;
const POPOVER_GAP = 14;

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

function computePopoverPosition(
  spotlight: SpotlightRect | null,
  cardWidth: number,
  cardHeight: number,
  vw: number,
  vh: number
): PopoverPosition {
  const safeWidth = Math.min(cardWidth, Math.max(200, vw - VIEWPORT_MARGIN * 2));
  const safeHeight = Math.min(cardHeight, Math.max(160, vh - VIEWPORT_MARGIN * 2));

  if (!spotlight) {
    return {
      left: Math.max(VIEWPORT_MARGIN, Math.round((vw - safeWidth) / 2)),
      top: Math.max(VIEWPORT_MARGIN, Math.round((vh - safeHeight) / 2)),
      centered: true,
    };
  }

  const targetCenterX = spotlight.left + spotlight.width / 2;
  const clampedLeft = Math.max(
    VIEWPORT_MARGIN,
    Math.min(vw - safeWidth - VIEWPORT_MARGIN, Math.round(targetCenterX - safeWidth / 2))
  );

  const spaceBelow = vh - (spotlight.top + spotlight.height) - VIEWPORT_MARGIN;
  const spaceAbove = spotlight.top - VIEWPORT_MARGIN;

  if (spaceBelow >= safeHeight + POPOVER_GAP) {
    return {
      left: clampedLeft,
      top: Math.round(spotlight.top + spotlight.height + POPOVER_GAP),
      centered: false,
    };
  }

  if (spaceAbove >= safeHeight + POPOVER_GAP) {
    return {
      left: clampedLeft,
      top: Math.round(spotlight.top - safeHeight - POPOVER_GAP),
      centered: false,
    };
  }

  return {
    left: Math.max(VIEWPORT_MARGIN, Math.round((vw - safeWidth) / 2)),
    top: Math.max(VIEWPORT_MARGIN, Math.round((vh - safeHeight) / 2)),
    centered: true,
  };
}

export function TutorialOverlay({
  tutorialId,
  stepIndex,
  viewport,
  onNext,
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
  const [popoverPos, setPopoverPos] = useState<PopoverPosition>({
    top: 80,
    left: VIEWPORT_MARGIN,
    centered: true,
  });

  // Capture-phase keyboard handler prevents underlying arena shortcuts from firing during tour
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        onSkip();
      } else if (event.key === "ArrowRight" || event.key === "Enter") {
        const target = event.target as HTMLElement | null;
        if (event.key === "Enter" && target?.tagName === "BUTTON") {
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        onNext();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (safeIndex > 0) {
          onPrev();
        }
      } else if (
        event.key === "z" ||
        event.key === "Z" ||
        event.key === "s" ||
        event.key === "S"
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onNext, onPrev, onSkip, safeIndex]);

  useLayoutEffect(() => {
    if (!step) {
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
        const isOutOfView = initialRect.top < 60 || initialRect.bottom > vh - 60;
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

      const nextSpotlight = target ? clampSpotlightRect(target.getBoundingClientRect(), vw, vh) : null;
      const cardRect = cardRef.current?.getBoundingClientRect();
      const cardWidth = cardRect && cardRect.width > 0 ? cardRect.width : Math.min(340, vw - 24);
      const cardHeight = cardRect && cardRect.height > 0 ? cardRect.height : 240;

      setSpotlight(nextSpotlight);
      setPopoverPos(computePopoverPosition(nextSpotlight, cardWidth, cardHeight, vw, vh));
    };

    const scheduleMeasure = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measure);
    };

    scheduleMeasure();
    // Second measurement after smooth scroll settles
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
  }, [step]);

  if (!definition || !step) {
    return null;
  }

  const isFirst = safeIndex === 0;
  const isLast = safeIndex === steps.length - 1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${definition.title} — Step ${safeIndex + 1} of ${steps.length}`}
      data-testid="tutorial-overlay"
      data-tutorial-active={tutorialId}
      data-tutorial-step-index={safeIndex}
      data-tutorial-viewport={viewport}
      className="fixed inset-0 z-[70] overflow-hidden"
    >
      {/* Dimmed Backdrop / Spotlight Cutout */}
      {spotlight ? (
        <>
          {/* Click blocker behind tooltip so underlying cards cannot be accidentally picked */}
          <div className="fixed inset-0 bg-transparent" aria-hidden="true" />
          <div
            aria-hidden="true"
            data-testid="tutorial-spotlight-ring"
            style={{
              top: `${spotlight.top}px`,
              left: `${spotlight.left}px`,
              width: `${spotlight.width}px`,
              height: `${spotlight.height}px`,
              boxShadow: "0 0 0 9999px rgba(9, 9, 11, 0.64)",
            }}
            className="pointer-events-none fixed rounded-[2px] border-[3px] border-[#FFE600] ring-2 ring-black transition-all duration-150"
          />
        </>
      ) : (
        <div className="fixed inset-0 bg-black/65 backdrop-blur-[1px]" aria-hidden="true" />
      )}

      {/* Neo-Brutalist Step Popover Card */}
      <div
        ref={cardRef}
        data-testid="tutorial-step-card"
        style={{
          top: `${popoverPos.top}px`,
          left: `${popoverPos.left}px`,
        }}
        className="fixed z-[75] w-[min(352px,calc(100vw-24px))] max-w-[calc(100vw-24px)] overflow-hidden rounded-[2px] border-[3px] border-black bg-white shadow-[6px_6px_0px_#000000] transition-all duration-150"
      >
        {/* Top Acid Yellow Header Bar */}
        <div className="flex items-center justify-between gap-2 border-b-[3px] border-black bg-[#FFE600] px-3 py-2 text-black">
          <div className="flex min-w-0 items-center gap-1.5">
            <Compass className="h-4 w-4 shrink-0" />
            <span className="truncate font-display text-xs uppercase tracking-tight">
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
              className="inline-flex h-7 items-center gap-1 rounded-[2px] border-2 border-black bg-[#FF2E93] px-2 font-mono text-[10px] font-bold uppercase text-white shadow-[2px_2px_0px_#000000] transition-transform hover:-translate-x-[1px] hover:-translate-y-[1px] cursor-pointer"
            >
              <X className="h-3 w-3" />
              <span>Skip</span>
            </button>
          </div>
        </div>

        {/* Step Content */}
        <div className="space-y-2.5 p-3.5 sm:p-4">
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
            className="font-display text-base uppercase leading-snug tracking-tight text-black sm:text-lg"
          >
            {step.title}
          </h2>

          <p
            data-testid="tutorial-step-body"
            className="text-xs font-medium leading-relaxed text-[#27272A] sm:text-sm"
          >
            {step.body}
          </p>

          {step.tip ? (
            <p className="rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 py-1.5 font-mono text-[11px] font-bold text-black">
              Tip: {step.tip}
            </p>
          ) : null}
        </div>

        {/* Navigation Footer */}
        <div className="flex items-center justify-between gap-2 border-t-2 border-black bg-[#F4F0EA] px-3 py-2.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onPrev}
            disabled={isFirst}
            data-testid="tutorial-back-button"
            className="h-8 px-2.5 text-[11px]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Button>

          <div className="flex items-center gap-1.5" aria-hidden="true">
            {steps.map((s, idx) => (
              <span
                key={s.id}
                className={`h-2.5 rounded-[1px] border border-black transition-all ${
                  idx === safeIndex
                    ? "w-5 bg-[#FFE600]"
                    : idx < safeIndex
                      ? "w-2.5 bg-[#A3E635]"
                      : "w-2.5 bg-white"
                }`}
              />
            ))}
          </div>

          <Button
            type="button"
            variant={isLast ? "success" : "default"}
            size="sm"
            onClick={onNext}
            data-testid="tutorial-next-button"
            className="h-8 px-3 text-[11px]"
          >
            {isLast ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Done
              </>
            ) : (
              <>
                Next
                <ArrowRight className="h-3.5 w-3.5" />
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
