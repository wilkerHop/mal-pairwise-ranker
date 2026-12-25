import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, Clock, Swords } from "lucide-react";
import { AppNavbar } from "@/components/layout/app-navbar";
import { ThemeToggleButton } from "@/components/layout/theme-toggle-button";
import { ProfileStatsView } from "@/components/profile/profile-stats-view";
import { Button } from "@/components/ui/button";
import { getCurrentUserBasic } from "@/server/auth";
import { getPublicProfileSnapshotByUsername } from "@/server/profile/snapshot";

export const dynamic = "force-dynamic";

interface PublicProfilePageProps {
  params: Promise<{ username: string }>;
}

function safeDecodeUsername(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: PublicProfilePageProps): Promise<Metadata> {
  const { username } = await params;
  const decoded = safeDecodeUsername(username);
  if (!decoded) {
    return {
      title: "Profile Not Found — MAL Pairwise Ranker",
      description: "Static shareable anime taste showcase on MAL Pairwise Ranker.",
    };
  }
  const { snapshot } = await getPublicProfileSnapshotByUsername(decoded);

  if (!snapshot) {
    return {
      title: `${decoded} — MAL Pairwise Ranker`,
      description: "Static shareable anime taste showcase on MAL Pairwise Ranker.",
    };
  }

  const topChamp = snapshot.stats.topChosenCards[0]?.anime.titleEn;
  const desc = `${snapshot.username}'s Anime Taste Persona: ${snapshot.stats.persona.title} • ${snapshot.stats.totalComparisons.toLocaleString()} pairwise battles${topChamp ? ` • #1 Champion: ${topChamp}` : ""}.`;

  return {
    title: `${snapshot.username} — Anime Taste Profile | MAL Pairwise Ranker`,
    description: desc,
    openGraph: {
      title: `${snapshot.username} — ${snapshot.stats.persona.title}`,
      description: desc,
      type: "profile",
    },
    twitter: {
      card: "summary",
      title: `${snapshot.username} — ${snapshot.stats.persona.title}`,
      description: desc,
    },
  };
}

function PublicHeader() {
  return (
    <header className="sticky top-0 z-30 border-b-[3px] border-black bg-white">
      <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6 md:h-14">
        <Link
          href="/"
          className="flex min-w-0 shrink-0 items-center gap-2 text-black transition-transform duration-100 hover:-translate-x-[1px] hover:-translate-y-[1px]"
        >
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000] md:h-8 md:w-8">
            <Swords className="h-3.5 w-3.5 md:h-4 md:w-4" />
          </span>
          <span className="font-display text-xs uppercase tracking-tight text-black md:text-sm">
            MAL Ranker
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggleButton />
          <Button asChild size="sm" className="h-7 px-2.5 text-[10px] md:h-8 md:px-3 md:text-xs">
            <a href="/api/auth/mal">
              <span>Connect to MAL</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </a>
          </Button>
        </div>
      </div>
    </header>
  );
}

export default async function PublicProfilePage({ params }: PublicProfilePageProps) {
  const { username } = await params;
  const decodedUsername = safeDecodeUsername(username);
  if (!decodedUsername) {
    notFound();
  }

  const [lookup, viewer] = await Promise.all([
    getPublicProfileSnapshotByUsername(decodedUsername),
    getCurrentUserBasic(),
  ]);

  if (!lookup.userExists) {
    notFound();
  }

  return (
    <div className="min-h-screen w-full max-w-full">
      {viewer ? (
        <AppNavbar user={{ malUsername: viewer.malUsername, avatarUrl: viewer.avatarUrl }} />
      ) : (
        <PublicHeader />
      )}

      <main
        className={`mx-auto w-full max-w-6xl px-3 py-5 sm:px-6 sm:py-10 ${
          viewer ? "pb-24 md:pb-10" : "pb-12"
        }`}
      >
        {lookup.snapshot ? (
          <ProfileStatsView
            mode="public"
            initialSnapshot={lookup.snapshot}
            viewerIsSignedIn={Boolean(viewer)}
          />
        ) : (
          <section
            data-testid="public-profile-unpublished"
            className="mx-auto max-w-xl rounded-[2px] border-[3px] border-black bg-white p-6 text-center shadow-[6px_6px_0px_#000000] sm:p-8"
          >
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-[2px] border-2 border-black bg-[#FFE600] text-black shadow-[3px_3px_0px_#000000]">
              <Clock className="h-6 w-6" />
            </span>
            <h1 className="mt-4 font-display text-xl uppercase text-black sm:text-2xl">
              {lookup.canonicalUsername ?? decodedUsername}
            </h1>
            <p className="mt-2 font-mono text-xs font-bold text-[#3F3F46] sm:text-sm">
              This ranker hasn&apos;t generated their public profile snapshot yet. Check back after they visit their Profile page!
            </p>
            <div className="mt-5 flex justify-center">
              <Button asChild size="sm">
                <Link href="/">Explore MAL Pairwise Ranker</Link>
              </Button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
