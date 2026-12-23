import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Swords, Trophy } from "lucide-react";
import { CollectionsWorkspace } from "@/components/dashboard/collections-workspace";
import { SyncActions } from "@/components/dashboard/sync-actions";
import { AppNavbar } from "@/components/layout/app-navbar";
import { PageLoadingSkeleton } from "@/components/layout/page-loading-skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUserWithCounts } from "@/server/auth";
import { getUserFilterFacets, listUserCollections } from "@/server/collections/service";

export const dynamic = "force-dynamic";

async function DashboardDataSection({
  userId,
  excludeHentai,
  syncedAnimeCount,
}: {
  userId: string;
  excludeHentai: boolean;
  syncedAnimeCount: number;
}) {
  const [collections, facets] = await Promise.all([
    listUserCollections(userId),
    getUserFilterFacets(userId, excludeHentai),
  ]);

  return (
    <>
      <section className="mt-5 grid grid-cols-1 gap-3.5 sm:mt-7 sm:grid-cols-3 sm:gap-5">
        <Card className="bg-[#FFE600]">
          <CardHeader className="pb-2">
            <CardDescription className="font-mono text-xs font-bold uppercase text-black/80">
              Synced Scored Anime
            </CardDescription>
            <CardTitle
              className="font-display text-4xl text-black"
              data-testid="synced-anime-count"
            >
              {syncedAnimeCount}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="outline">Score &gt; 0 synced from MAL</Badge>
          </CardContent>
        </Card>

        <Card className="bg-[#00F0FF]">
          <CardHeader className="pb-2">
            <CardDescription className="font-mono text-xs font-bold uppercase text-black/80">
              Active Collections
            </CardDescription>
            <CardTitle className="font-display text-4xl text-black" data-testid="collection-count">
              {collections.length}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="outline">Isolated ranking lists</Badge>
          </CardContent>
        </Card>

        <Card className="bg-[#A3E635]">
          <CardHeader className="pb-2">
            <CardDescription className="font-mono text-xs font-bold uppercase text-black/80">
              Studios / Genres
            </CardDescription>
            <CardTitle className="font-display text-4xl text-black">
              {facets.studios.length} / {facets.genres.length}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="outline">Dynamic filter facets</Badge>
          </CardContent>
        </Card>
      </section>

      <section className="mt-10">
        <CollectionsWorkspace
          key={collections.map((c) => `${c.id}:${c.itemCount}:${c.progress.completed}`).join("|")}
          initialCollections={collections}
          facets={facets}
        />
      </section>
    </>
  );
}

export default async function DashboardPage() {
  const user = await getCurrentUserWithCounts();
  if (!user) {
    redirect("/");
  }

  return (
    <div className="min-h-screen">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto max-w-6xl px-3 py-5 pb-24 sm:px-6 sm:py-10 md:pb-10">
        <header className="flex flex-wrap items-center justify-between gap-4 rounded-[2px] border-[3px] border-black bg-white p-4 shadow-[4px_4px_0px_#000000] sm:p-5 sm:shadow-[6px_6px_0px_#000000]">
          <div className="flex items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-[#FFE600] text-black shadow-[3px_3px_0px_#000000]">
              <Swords className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-xl uppercase tracking-tight text-black sm:text-2xl">
                MAL Pairwise Ranker
              </h1>
              <p className="font-mono text-xs font-bold text-[#3F3F46]">
                Connected as <span className="text-black">{user.malUsername}</span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Button asChild size="sm" variant="default">
              <Link href="/rankings">
                <Trophy className="h-4 w-4" />
                Global Rankings
              </Link>
            </Button>
            <SyncActions
              initialSyncedAt={user.lastSyncedAt ? user.lastSyncedAt.toISOString() : null}
            />
          </div>
        </header>

        <Suspense fallback={<PageLoadingSkeleton variant="dashboard" />}>
          <DashboardDataSection
            userId={user.id}
            excludeHentai={user.excludeHentai}
            syncedAnimeCount={user._count.animeEntries}
          />
        </Suspense>
      </main>
    </div>
  );
}
