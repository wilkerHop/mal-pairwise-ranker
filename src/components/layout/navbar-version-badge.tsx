import { APP_VERSION_TAG } from "@/lib/versioning";

interface NavbarVersionBadgeProps {
  className?: string;
}

/**
 * Discreet Space Mono version micro-pill rendered next to the brand title in the navbar.
 * Uses semantic theme tokens mapped in globals.css so contrast stays crisp in both Light and Dark modes.
 */
export function NavbarVersionBadge({ className = "" }: NavbarVersionBadgeProps) {
  return (
    <span
      data-testid="navbar-app-version"
      role="note"
      aria-label={`App version ${APP_VERSION_TAG}`}
      title={`MAL Pairwise Ranker ${APP_VERSION_TAG}`}
      className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-[2px] border border-border/35 bg-[#F4F0EA] px-1 py-0.5 font-mono text-[9px] leading-none font-normal tracking-tight text-[#3F3F46] opacity-80 select-none sm:px-1.5 sm:text-[10px] ${className}`}
    >
      {APP_VERSION_TAG}
    </span>
  );
}
