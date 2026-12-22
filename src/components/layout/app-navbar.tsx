"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Infinity as InfinityIcon,
  Layers,
  Settings,
  Swords,
  Trophy,
  User,
} from "lucide-react";

export interface NavbarUser {
  malUsername: string;
  avatarUrl: string | null;
}

interface AppNavbarProps {
  user: NavbarUser;
}

const NAV_ITEMS = [
  { href: "/", label: "Endless", icon: InfinityIcon },
  { href: "/rankings", label: "Rankings", icon: Trophy },
  { href: "/dashboard", label: "Lists", icon: Layers },
  { href: "/profile", label: "Profile", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function AppNavbar({ user }: AppNavbarProps) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 border-b-[3px] border-black bg-white">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
        <Link
          href="/"
          className="flex shrink-0 items-center gap-2 text-black transition-transform duration-100 hover:-translate-x-[1px] hover:-translate-y-[1px]"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-[2px] border-2 border-black bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000]">
            <Swords className="h-4 w-4" />
          </span>
          <span className="hidden font-display text-sm uppercase tracking-tight md:inline">
            MAL Ranker
          </span>
        </Link>

        <nav
          className="flex items-center gap-1 overflow-x-auto py-1"
          aria-label="Primary navigation"
        >
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/"
                ? pathname === "/"
                : pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border-2 px-2 py-1 font-mono text-[11px] font-bold uppercase transition-all duration-100 sm:px-3 ${
                  active
                    ? "border-black bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000]"
                    : "border-transparent text-black hover:border-black hover:bg-[#00F0FF]"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden xs:inline sm:inline">{label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Discrete MAL user profile avatar */}
        <Link
          href="/profile"
          title={`Signed in as ${user.malUsername} — Profile & Stats`}
          aria-label={`Profile and stats for ${user.malUsername}`}
          data-testid="navbar-user-avatar"
          className="group shrink-0"
        >
          <span className="relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-[2px] border-2 border-black bg-[#F4F0EA] shadow-[2px_2px_0px_#000000] transition-transform duration-100 group-hover:-translate-x-[1px] group-hover:-translate-y-[1px] group-hover:shadow-[3px_3px_0px_#000000]">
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
    </header>
  );
}
