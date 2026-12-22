import Link from "next/link";
import { redirect } from "next/navigation";
import { Swords, Trophy } from "lucide-react";
import { CollectionsWorkspace } from "@/components/dashboard/collections-workspace";
import { SyncActions } from "@/components/dashboard/sync-actions";
import { AppNavbar } from "@/components/layout/app-navbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/server/auth";
import { getUserFilterFacets, listUserCollections } from "@/server/collections/service";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/");
  }

  const [collections, facets] = await Promise.all([
    listUserCollections(user.id),
    getUserFilterFacets(user.id),
  ]);

  return (
    <div className="min-h-screen">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto max-w-6xl px-6 py-10">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/20 text-primary ring-1 ring-primary/40">
            <Swords className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              MAL Pairwise Ranker
            </h1>
            <p className="text-xs text-muted-foreground">
              Connected as <span className="font-medium text-foreground">{user.malUsername}</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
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

      <section className="mt-8 grid gap-6 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardDescription>Synced Scored Anime</CardDescription>
            <CardTitle className="text-3xl" data-testid="synced-anime-count">
              {user._count.animeEntries}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="secondary">Score &gt; 0 synced from MAL</Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Active Collections</CardDescription>
            <CardTitle className="text-3xl" data-testid="collection-count">
              {collections.length}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="outline">Isolated ranking lists</Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Available Studios / Genres</CardDescription>
            <CardTitle className="text-3xl">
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
      </main>
    </div>
  );
}
