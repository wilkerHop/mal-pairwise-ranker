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
  { href: "/dashboard", label: "Collections", icon: Layers },
  { href: "/profile", label: "Profile", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function AppNavbar({ user }: AppNavbarProps) {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-30 border-b border-border/60 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-foreground hover:opacity-90 transition-opacity"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/20 text-primary ring-1 ring-primary/40">
            <Swords className="h-4 w-4" />
          </span>
          <span className="hidden sm:inline">MAL Pairwise Ranker</span>
        </Link>

        <nav className="flex items-center gap-1" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/"
                ? pathname === "/"
                : pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "bg-primary/15 text-primary ring-1 ring-primary/30"
                    : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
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
          className="group flex items-center rounded-full p-0.5 opacity-85 transition-opacity hover:opacity-100"
        >
          <span className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border/80 bg-secondary/70 ring-1 ring-transparent transition-all group-hover:ring-primary/50">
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
              <User className="h-4 w-4 text-muted-foreground" />
            )}
          </span>
        </Link>
      </div>
    </header>
  );
}
