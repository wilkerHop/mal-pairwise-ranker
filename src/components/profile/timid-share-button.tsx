"use client";

import { Share2 } from "lucide-react";

interface TimidShareButtonProps {
  hasUnacknowledgedUpdate: boolean;
  onClick: () => void;
}

/**
 * Timid side-edge Share button anchored discreetly at the right viewport edge.
 * Plays a shy horizontal edge peek-a-boo wobble + micro-tilt nudge ONLY while
 * the user hasn't clicked Share since the latest reload that produced stat updates.
 */
export function TimidShareButton({
  hasUnacknowledgedUpdate,
  onClick,
}: TimidShareButtonProps) {
  return (
    <div
      className="pointer-events-none fixed right-0 bottom-24 z-40 flex items-center justify-end md:top-1/2 md:bottom-auto md:-translate-y-1/2"
      data-testid="timid-share-container"
    >
      <button
        type="button"
        onClick={onClick}
        aria-label={
          hasUnacknowledgedUpdate
            ? "Share updated profile stats (new updates available)"
            : "Share profile stats"
        }
        title={
          hasUnacknowledgedUpdate
            ? "New stats ready to share!"
            : "Share profile cards or link"
        }
        data-testid="timid-share-button"
        data-attention={hasUnacknowledgedUpdate ? "true" : "false"}
        className={`pointer-events-auto relative flex flex-col items-center justify-center gap-1 rounded-l-[4px] border-y-[3px] border-l-[3px] border-r-0 border-black px-2 py-2.5 font-mono text-[10px] font-bold uppercase tracking-wider shadow-[-3px_3px_0px_#000000] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black cursor-pointer sm:px-2.5 sm:py-3 ${
          hasUnacknowledgedUpdate
            ? "zine-timid-edge-peek bg-[#FFE600] text-black hover:bg-[#FFF04D]"
            : "bg-white/95 text-black opacity-90 hover:bg-[#FFE600] hover:opacity-100"
        }`}
      >
        {hasUnacknowledgedUpdate ? (
          <span
            aria-hidden="true"
            data-testid="share-new-dot"
            className="zine-timid-dot-wink absolute -top-1.5 -left-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-black bg-[#FF2E93]"
          />
        ) : null}

        <Share2 className="h-4 w-4 shrink-0" />
        <span className="leading-none [writing-mode:vertical-rl]">Share</span>
      </button>
    </div>
  );
}
