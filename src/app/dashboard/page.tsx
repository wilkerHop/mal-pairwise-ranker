import { redirect } from "next/navigation";
import { Swords } from "lucide-react";
import { SyncActions } from "@/components/dashboard/sync-actions";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/");
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-6 py-10">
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
        <SyncActions initialSyncedAt={user.lastSyncedAt ? user.lastSyncedAt.toISOString() : null} />
      </header>

      <section className="mt-8 grid gap-6 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardDescription>Synced Scored Anime</CardDescription>
            <CardTitle className="text-3xl" data-testid="synced-anime-count">
              {user._count.animeEntries}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="secondary">Score &gt; 0 synced from MyAnimeList</Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardDescription>Active Collections</CardDescription>
            <CardTitle className="text-3xl">{user._count.collections}</CardTitle>
          </CardHeader>
          <CardContent>
            <Badge variant="outline">Independent ranked lists</Badge>
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
