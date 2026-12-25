import { Suspense } from "react";
import { headers } from "next/headers";
import Link from "next/link";
import { ArrowRight, Info, Layers, ShieldCheck, Swords } from "lucide-react";
import {
  DevPreviewLandingCard,
  type DevPreviewUserOption,
} from "@/components/auth/dev-preview-switch";
import { AppNavbar } from "@/components/layout/app-navbar";
import { NavbarVersionBadge } from "@/components/layout/navbar-version-badge";
import { PageLoadingSkeleton } from "@/components/layout/page-loading-skeleton";
import { ThemeToggleButton } from "@/components/layout/theme-toggle-button";
import { EndlessArena } from "@/components/sorting/endless-arena";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAllowedDevMalUsers, isPreviewDevModeAllowed } from "@/lib/auth/dev-preview";
import { APP_VERSION_TAG } from "@/lib/versioning";
import { getCurrentUserBasic } from "@/server/auth";
import { getEndlessSortingData } from "@/server/collections/service";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  missing_oauth_state: "Your MAL login session expired or was missing. Please try connecting again.",
  invalid_oauth_state: "OAuth state validation failed. Please start the MAL sign-in again.",
  oauth_exchange_failed:
    "Could not complete sign-in with MyAnimeList. Check your MAL OAuth credentials and try again.",
  database_error:
    "Signed in with MyAnimeList, but could not save your account to the database. Verify your database connection and schema.",
  access_denied: "MyAnimeList authorization was cancelled.",
};

interface HomePageProps {
  searchParams: Promise<{ authError?: string }>;
}

async function EndlessArenaStream({
  userId,
  excludeHentai,
}: {
  userId: string;
  excludeHentai: boolean;
}) {
  const endlessData = await getEndlessSortingData(userId, excludeHentai);
  return <EndlessArena initialData={endlessData} />;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const user = await getCurrentUserBasic();

  if (user) {
    return (
      <div className="flex h-dvh w-full max-w-full flex-col overflow-hidden pb-14 md:block md:h-auto md:min-h-screen md:overflow-visible md:pb-0">
        <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
        <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden px-2 py-1.5 md:block md:overflow-visible md:px-6 md:py-8">
          <Suspense fallback={<PageLoadingSkeleton variant="arena" />}>
            <EndlessArenaStream userId={user.id} excludeHentai={user.excludeHentai} />
          </Suspense>
        </main>
      </div>
    );
  }

  const params = await searchParams;
  const authErrorMessage = params.authError
    ? (AUTH_ERROR_MESSAGES[params.authError] ?? "Authentication with MyAnimeList failed.")
    : null;

  const hdrs = await headers();
  const requestHost = hdrs.get("x-forwarded-host") ?? hdrs.get("host");
  let devPreviewUsers: DevPreviewUserOption[] = [];
  if (isPreviewDevModeAllowed(process.env, requestHost)) {
    const allowlist = getAllowedDevMalUsers();
    const rows = await db.user.findMany({
      where: {
        OR: allowlist.map((username) => ({
          malUsername: { equals: username, mode: "insensitive" as const },
        })),
      },
      select: {
        malUsername: true,
        avatarUrl: true,
        _count: {
          select: {
            animeEntries: true,
            collections: true,
          },
        },
      },
      orderBy: { malUsername: "asc" },
    });
    devPreviewUsers = rows.map((u) => ({
      malUsername: u.malUsername,
      avatarUrl: u.avatarUrl,
      animeCount: u._count.animeEntries,
      collectionCount: u._count.collections,
    }));
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-6xl flex-col justify-between px-4 py-8 sm:px-6 sm:py-12">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-[2px] border-[3px] border-black bg-white px-4 py-3 shadow-[6px_6px_0px_#000000]">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-[#FFE600] text-black shadow-[3px_3px_0px_#000000]">
            <Swords className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <p className="font-display text-sm uppercase tracking-tight text-black">
                MAL Pairwise Ranker
              </p>
              <NavbarVersionBadge />
            </div>
            <p className="font-mono text-[11px] font-bold uppercase text-[#3F3F46]">
              Exhaustive Head-to-Head Anime Zine
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/about"
            aria-label="About"
            data-testid="nav-about-link"
            className="zine-press inline-flex h-7 shrink-0 items-center justify-center gap-1.5 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 font-mono text-[10px] font-bold uppercase text-black shadow-[2px_2px_0px_#000000] hover:bg-[#00F0FF] md:h-8 md:text-[11px]"
          >
            <Info className="h-3.5 w-3.5 shrink-0" />
            <span>About</span>
          </Link>
          <ThemeToggleButton />
          <Badge variant="secondary">MAL API v2</Badge>
        </div>
      </header>

      <section className="my-12 grid gap-8 lg:grid-cols-12 lg:items-center">
        <div className="space-y-6 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="default">Built for MyAnimeList Collectors</Badge>
            <Badge variant="magenta">ISSUE #01</Badge>
          </div>
          <h1 className="font-display text-4xl uppercase leading-[1.02] tracking-tight text-black sm:text-6xl">
            MAL Pairwise{" "}
            <span className="inline-block -rotate-1 border-[3px] border-black bg-[#FFE600] px-3 py-0.5 shadow-[5px_5px_0px_#000000]">
              Ranker
            </span>
          </h1>
          <p className="max-w-2xl text-base font-medium leading-relaxed text-[#27272A] sm:text-lg">
            Break every tie in your MyAnimeList scores. Sync all of your scored anime, slice them
            into dynamic filtered collections, and sort each list independently through fast,
            tactile head-to-head matchups.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Button asChild size="lg" className="h-14 px-8 text-base shadow-[6px_6px_0px_#000000]">
              <a href="/api/auth/mal">
                Connect to MAL
                <ArrowRight className="h-5 w-5" />
              </a>
            </Button>
          </div>
          {authErrorMessage ? (
            <div
              role="alert"
              className="rounded-[2px] border-[3px] border-black bg-[#FF2E93] px-4 py-3 font-mono text-xs font-bold text-white shadow-[4px_4px_0px_#000000]"
            >
              {authErrorMessage}
            </div>
          ) : null}
          {devPreviewUsers.length > 0 ? <DevPreviewLandingCard users={devPreviewUsers} /> : null}
        </div>

        <div className="grid gap-5 lg:col-span-5">
          <Card className="bg-[#FFE600]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Layers className="h-5 w-5 text-black" />
                Isolated Dynamic Collections
              </CardTitle>
              <CardDescription className="font-medium text-black/80">
                Create unlimited lists by MAL score, studio, genre, or release season. Every
                collection keeps its own isolated ranking state.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card className="bg-[#00F0FF]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Swords className="h-5 w-5 text-black" />
                Exhaustive All-Pairs Engine
              </CardTitle>
              <CardDescription className="font-medium text-black/80">
                Compare every combination head-to-head using tap or keyboard shortcuts (← / → / Z
                to undo), with instant optimistic persistence.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card className="bg-[#A3E635]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-5 w-5 text-black" />
                Encrypted MAL OAuth2 PKCE
              </CardTitle>
              <CardDescription className="font-medium text-black/80">
                Official MAL API v2 OAuth2 login with AES-256-GCM encrypted tokens and HTTP-only
                session cookies.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </section>

      <footer className="border-t-[3px] border-black pt-4 font-mono text-xs font-bold uppercase text-[#3F3F46]">
        Full-stack Next.js + Prisma + Supabase • {APP_VERSION_TAG}
      </footer>
    </main>
  );
}
