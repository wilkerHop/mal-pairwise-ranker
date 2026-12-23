"use client";

import { Moon, Sun } from "lucide-react";
import { useThemeMode } from "@/hooks/use-theme-mode";

interface ThemeToggleButtonProps {
  compact?: boolean;
  className?: string;
}

/**
 * Always-available Neo-Brutalist Dark/Light Mode toggle button.
 */
export function ThemeToggleButton({
  compact = false,
  className = "",
}: ThemeToggleButtonProps) {
  const { isDark, toggleTheme } = useThemeMode();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-pressed={isDark}
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
      data-testid="theme-toggle"
      data-theme-mode={isDark ? "dark" : "light"}
      className={`zine-press inline-flex shrink-0 items-center justify-center gap-1.5 rounded-[2px] border-2 border-black font-mono text-[10px] font-bold uppercase shadow-[2px_2px_0px_#000000] cursor-pointer ${
        isDark
          ? "bg-[#FFE600] text-black hover:bg-[#00F0FF]"
          : "bg-[#F4F0EA] text-black hover:bg-[#FFE600]"
      } ${compact ? "h-7 w-7 p-0" : "h-7 px-2 md:h-8 md:px-2.5 md:text-[11px]"} ${className}`}
    >
      {isDark ? (
        <Sun className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <Moon className="h-3.5 w-3.5 shrink-0" />
      )}
      {!compact ? <span className="hidden sm:inline">{isDark ? "Light" : "Dark"}</span> : null}
    </button>
  );
}
