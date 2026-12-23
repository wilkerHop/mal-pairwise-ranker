"use client";

import { MessageCircleQuestion } from "lucide-react";

export const ARENA_CTA_PROMPTS = [
  "Which one was best?",
  "Which one did you enjoy more?",
  "Which one felt better watching?",
  "Which one left a bigger mark?",
  "Which one would you rewatch first?",
  "Which one hits harder?",
  "Which one deserves the higher spot?",
] as const;

export function pickArenaPrompt(seedKey: string): string {
  let hash = 0;
  for (let i = 0; i < seedKey.length; i += 1) {
    hash = (hash * 31 + seedKey.charCodeAt(i)) >>> 0;
  }
  return ARENA_CTA_PROMPTS[hash % ARENA_CTA_PROMPTS.length]!;
}

interface ArenaPromptBannerProps {
  promptKey: string;
}

export function ArenaPromptBanner({ promptKey }: ArenaPromptBannerProps) {
  const prompt = pickArenaPrompt(promptKey);

  return (
    <div className="flex min-w-0 max-w-full justify-center px-1" data-testid="arena-cta-prompt">
      <div className="inline-flex max-w-full items-center gap-1.5 rounded-[2px] border-2 border-black bg-[#FFE600] px-2.5 py-1 shadow-[3px_3px_0px_#000000] md:px-4 md:py-1.5">
        <MessageCircleQuestion className="h-3.5 w-3.5 shrink-0 text-black md:h-4 md:w-4" />
        <p className="truncate font-display text-xs uppercase tracking-wide text-black md:text-sm">
          {prompt}
        </p>
      </div>
    </div>
  );
}
