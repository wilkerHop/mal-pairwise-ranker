import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Swords } from "lucide-react";
import { AboutView } from "@/components/about/about-view";
import { AppNavbar } from "@/components/layout/app-navbar";
import { NavbarVersionBadge } from "@/components/layout/navbar-version-badge";
import { ThemeToggleButton } from "@/components/layout/theme-toggle-button";
import { Button } from "@/components/ui/button";
import { getCurrentUserBasic } from "@/server/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About — MAL Pairwise Ranker",
  description:
    "Learn how MAL Pairwise Ranker works: exhaustive pairwise sorting, similarity scheduling, strength-weighted rankings, constellation graphs, and credits.",
};

export default async function AboutPage() {
  const user = await getCurrentUserBasic();

  if (user) {
    return (
      <div className="min-h-screen">
        <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
        <main className="mx-auto max-w-6xl px-3 py-5 pb-24 sm:px-6 sm:py-10 md:pb-12">
          <AboutView isSignedIn username={user.malUsername} />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-30 border-b-[3px] border-black bg-white">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-1.5 px-2.5 sm:gap-2 sm:px-6 md:h-14">
          <div className="flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-2">
            <Link
              href="/"
              className="flex min-w-0 shrink-0 items-center gap-1.5 text-black transition-transform duration-100 hover:-translate-x-[1px] hover:-translate-y-[1px] sm:gap-2"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000] md:h-8 md:w-8">
                <Swords className="h-3.5 w-3.5 md:h-4 md:w-4" />
              </span>
              <span className="font-display whitespace-nowrap text-xs uppercase tracking-tight text-black md:text-sm">
                MAL Ranker
              </span>
            </Link>
            <NavbarVersionBadge />
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggleButton />
            <Button
              asChild
              size="sm"
              className="h-7 px-2 text-[10px] sm:px-2.5 md:h-8 md:px-3 md:text-xs"
            >
              <a href="/api/auth/mal" aria-label="Connect to MAL">
                <span>
                  Connect<span className="hidden sm:inline"> to MAL</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" />
              </a>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 py-5 sm:px-6 sm:py-10">
        <AboutView isSignedIn={false} />
      </main>
    </div>
  );
}
