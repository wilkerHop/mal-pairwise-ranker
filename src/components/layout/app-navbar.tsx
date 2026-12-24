"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Infinity as InfinityIcon,
  Info,
  Layers,
  Settings,
  Sparkles,
  Swords,
  Trophy,
  User,
} from "lucide-react";
import { emitTutorialAction } from "@/hooks/use-tutorials";
import { ThemeToggleButton } from "./theme-toggle-button";

export interface NavbarUser {
  malUsername: string;
  avatarUrl: string | null;
}

interface AppNavbarProps {
  user: NavbarUser;
  hideMobileBottomNav?: boolean;
}

const NAV_ITEMS = [
  { href: "/", label: "Endless", icon: InfinityIcon },
  { href: "/rankings", label: "Rankings", icon: Trophy },
  { href: "/dashboard", label: "Lists", icon: Layers },
  { href: "/profile", label: "Profile", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function AppNavbar({ user, hideMobileBottomNav = false }: AppNavbarProps) {
  const pathname = usePathname();
  const aboutActive = pathname === "/about" || pathname.startsWith("/about/");
  const constellationActive =
    pathname === "/constellation" ||
    pathname.startsWith("/constellation/") ||
    /^\/collections\/[^/]+\/constellation\/?$/.test(pathname);

  return (
    <>
      {/* Top Bar: Minimal bar on mobile, full nav on desktop */}
      <header className="sticky top-0 z-30 border-b-[3px] border-black bg-white">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6 md:h-14">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 text-black transition-transform duration-100 hover:-translate-x-[1px] hover:-translate-y-[1px]"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-[2px] border-2 border-black bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000] md:h-8 md:w-8">
              <Swords className="h-3.5 w-3.5 md:h-4 md:w-4" />
            </span>
            <span className="font-display text-xs uppercase tracking-tight text-black md:text-sm">
              MAL Ranker
            </span>
          </Link>

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-1 md:flex lg:gap-1.5" aria-label="Primary navigation">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active =
                href === "/"
                  ? pathname === "/"
                  : pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => {
                    if (href === "/rankings" || href === "/dashboard") {
                      emitTutorialAction("endless:open-link");
                    }
                  }}
                  aria-label={label}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border-2 px-2.5 py-1 font-mono text-[11px] font-bold uppercase transition-all duration-100 lg:px-3 ${
                    active
                      ? "border-black bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000]"
                      : "border-transparent text-black hover:border-black hover:bg-[#00F0FF]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{label}</span>
                </Link>
              );
            })}
            <Link
              href="/constellation"
              aria-label="Graph"
              aria-current={constellationActive ? "page" : undefined}
              data-testid="nav-constellation-link"
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border-2 px-2.5 py-1 font-mono text-[11px] font-bold uppercase transition-all duration-100 lg:px-3 ${
                constellationActive
                  ? "border-black bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000]"
                  : "border-transparent text-black hover:border-black hover:bg-[#00F0FF]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>Graph</span>
            </Link>
            <Link
              href="/about"
              aria-label="About"
              aria-current={aboutActive ? "page" : undefined}
              data-testid="nav-about-link"
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border-2 px-2.5 py-1 font-mono text-[11px] font-bold uppercase transition-all duration-100 lg:px-3 ${
                aboutActive
                  ? "border-black bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000]"
                  : "border-transparent text-black hover:border-black hover:bg-[#00F0FF]"
              }`}
            >
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>About</span>
            </Link>
          </nav>

          {/* Mobile About Pill + Theme Toggle + Discrete MAL user profile avatar */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              href="/constellation"
              aria-label="Graph"
              aria-current={constellationActive ? "page" : undefined}
              data-testid="nav-constellation-link"
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border-2 px-2.5 py-1 font-mono text-[11px] font-bold uppercase transition-all duration-100 lg:px-3 ${
                constellationActive
                  ? "border-black bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000]"
                  : "border-transparent text-black hover:border-black hover:bg-[#00F0FF]"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>Graph</span>
            </Link>
            <Link
              href="/about"
              aria-label="About"
              title="About MAL Pairwise Ranker"
              aria-current={aboutActive ? "page" : undefined}
              data-testid="nav-about-link-mobile"
              className={`zine-press inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-[2px] border-2 border-black px-2 font-mono text-[10px] font-bold uppercase shadow-[2px_2px_0px_#000000] md:hidden ${
                aboutActive
                  ? "bg-[#FFE600] text-black"
                  : "bg-[#F4F0EA] text-black hover:bg-[#00F0FF]"
              }`}
            >
              <Info className="h-3.5 w-3.5 shrink-0" />
              <span>About</span>
            </Link>
            <ThemeToggleButton />
            <Link
              href="/profile"
              title={`Signed in as ${user.malUsername} — Profile & Stats`}
              aria-label={`Profile and stats for ${user.malUsername}`}
              data-testid="navbar-user-avatar"
              className="group shrink-0"
            >
              <span className="relative flex h-7 w-7 items-center justify-center overflow-hidden rounded-[2px] border-2 border-black bg-[#F4F0EA] shadow-[2px_2px_0px_#000000] transition-transform duration-100 group-hover:-translate-x-[1px] group-hover:-translate-y-[1px] md:h-8 md:w-8">
                {user.avatarUrl ? (
                  <Image
                    src={user.avatarUrl}
                    alt={user.malUsername}
                    fill
                    unoptimized
                    sizes="32px"
                    className="object-cover"
                  />
                ) : (
                  <User className="h-4 w-4 text-black" />
                )}
              </span>
            </Link>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Tab Bar (< 768px) */}
      {!hideMobileBottomNav ? (
        <nav
          aria-label="Mobile navigation"
          data-testid="mobile-bottom-nav"
          className="fixed inset-x-0 bottom-0 z-40 border-t-[3px] border-black bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
        >
          <div className="grid h-14 grid-cols-5 divide-x-2 divide-black">
            {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
              const active =
                href === "/"
                  ? pathname === "/"
                  : pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  href={href}
                  onClick={() => {
                    if (href === "/rankings" || href === "/dashboard") {
                      emitTutorialAction("endless:open-link");
                    }
                  }}
                  aria-label={label}
                  aria-current={active ? "page" : undefined}
                  className={`flex flex-col items-center justify-center gap-0.5 px-1 font-mono text-[9px] font-bold uppercase tracking-tight transition-colors ${
                    active ? "bg-[#FFE600] text-black" : "bg-white text-[#3F3F46] active:bg-[#00F0FF]"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0 text-black" />
                  <span className="truncate">{label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}
    </>
  );
}
