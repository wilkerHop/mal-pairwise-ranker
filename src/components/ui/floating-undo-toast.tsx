"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Undo2, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface FloatingUndoToastProps {
  count: number;
  label: string | null;
  onUndo: () => void;
  onDismiss?: () => void;
}

/**
 * Always-visible Neo-Brutalist floating undo toast anchored above the mobile bottom tab bar
 * (bottom-16 on mobile, bottom-6 on desktop) so users never have to scroll up to undo a flip.
 */
export function FloatingUndoToast({
  count,
  label,
  onUndo,
  onDismiss,
}: FloatingUndoToastProps) {
  return (
    <AnimatePresence>
      {count > 0 && label ? (
        <motion.div
          key="floating-undo-toast"
          initial={{ y: 28, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 28, opacity: 0 }}
          transition={{ duration: 0.14, ease: "easeOut" }}
          role="status"
          aria-live="polite"
          data-testid="undo-flip-banner"
          className="fixed inset-x-3 bottom-16 z-50 mx-auto flex max-w-lg items-center justify-between gap-2 rounded-[2px] border-[3px] border-black bg-[#FFE600] px-3 py-2.5 font-mono text-xs font-bold text-black shadow-[5px_5px_0px_#000000] md:bottom-6"
        >
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={onUndo}
              data-testid="undo-flip-button"
              className="h-8 shrink-0 px-2.5 text-[11px]"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Undo Flip{count > 1 ? ` (${count})` : ""}
            </Button>
            {onDismiss ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={onDismiss}
                aria-label="Dismiss undo notice"
                className="h-8 w-8 shrink-0"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            ) : null}
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
