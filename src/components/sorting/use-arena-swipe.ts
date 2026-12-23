"use client";

import { useCallback, useRef, useState } from "react";

export type SwipeIntent = "none" | "pick-left" | "pick-right" | "undo" | "skip";

export interface ArenaSwipeState {
  active: boolean;
  dx: number;
  dy: number;
  intent: SwipeIntent;
}

interface UseArenaSwipeOptions {
  enabled: boolean;
  canUndo: boolean;
  canSkip: boolean;
  onSwipeLeft: () => void;
  onSwipeRight: () => void;
  onSwipeDown: () => void;
  onSwipeUp: () => void;
}

const HORIZONTAL_THRESHOLD = 44;
const VERTICAL_THRESHOLD = 48;
const CLICK_SUPPRESS_DISTANCE = 14;
const AXIS_RATIO = 1.15;

export function classifySwipeIntent(
  dx: number,
  dy: number,
  canUndo: boolean,
  canSkip: boolean
): SwipeIntent {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);

  if (absX >= HORIZONTAL_THRESHOLD && absX > absY * AXIS_RATIO) {
    return dx < 0 ? "pick-left" : "pick-right";
  }

  if (absY >= VERTICAL_THRESHOLD && absY > absX * AXIS_RATIO) {
    if (dy > 0 && canUndo) {
      return "undo";
    }
    if (dy < 0 && canSkip) {
      return "skip";
    }
  }

  return "none";
}

export function useArenaSwipe({
  enabled,
  canUndo,
  canSkip,
  onSwipeLeft,
  onSwipeRight,
  onSwipeDown,
  onSwipeUp,
}: UseArenaSwipeOptions) {
  const [swipeState, setSwipeState] = useState<ArenaSwipeState>({
    active: false,
    dx: 0,
    dy: 0,
    intent: "none",
  });

  const startRef = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const lastSwipeTimestampRef = useRef(0);

  const resetSwipe = useCallback(() => {
    startRef.current = null;
    setSwipeState({ active: false, dx: 0, dy: 0, intent: "none" });
  }, []);

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!enabled) {
        return;
      }
      // Only track primary mouse button or touch/pen
      if (event.pointerType === "mouse" && event.button !== 0) {
        return;
      }
      startRef.current = {
        x: event.clientX,
        y: event.clientY,
        pointerId: event.pointerId,
      };
      setSwipeState({ active: true, dx: 0, dy: 0, intent: "none" });
    },
    [enabled]
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const origin = startRef.current;
      if (!origin || origin.pointerId !== event.pointerId) {
        return;
      }
      const dx = event.clientX - origin.x;
      const dy = event.clientY - origin.y;
      const intent = classifySwipeIntent(dx, dy, canUndo, canSkip);
      setSwipeState({ active: true, dx, dy, intent });
    },
    [canSkip, canUndo]
  );

  const finishGesture = useCallback(
    (clientX: number, clientY: number, pointerId: number) => {
      const origin = startRef.current;
      if (!origin || origin.pointerId !== pointerId) {
        return;
      }
      const dx = clientX - origin.x;
      const dy = clientY - origin.y;
      const distance = Math.hypot(dx, dy);

      if (distance >= CLICK_SUPPRESS_DISTANCE) {
        lastSwipeTimestampRef.current = Date.now();
      }

      const intent = classifySwipeIntent(dx, dy, canUndo, canSkip);
      resetSwipe();

      if (intent === "pick-left") {
        onSwipeLeft();
      } else if (intent === "pick-right") {
        onSwipeRight();
      } else if (intent === "undo") {
        onSwipeDown();
      } else if (intent === "skip") {
        onSwipeUp();
      }
    },
    [canSkip, canUndo, onSwipeDown, onSwipeLeft, onSwipeRight, onSwipeUp, resetSwipe]
  );

  const onPointerUp = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      finishGesture(event.clientX, event.clientY, event.pointerId);
    },
    [finishGesture]
  );

  const onPointerCancel = useCallback(() => {
    resetSwipe();
  }, [resetSwipe]);

  const wasRecentSwipe = useCallback(() => {
    return Date.now() - lastSwipeTimestampRef.current < 260;
  }, []);

  return {
    swipeState,
    wasRecentSwipe,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
    },
  };
}
