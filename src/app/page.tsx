import { ArrowRight, Layers, ShieldCheck, Swords } from "lucide-react";
import { AppNavbar } from "@/components/layout/app-navbar";
import { EndlessArena } from "@/components/sorting/endless-arena";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/server/auth";
import { getEndlessSortingData } from "@/server/collections/service";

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

export default async function HomePage({ searchParams }: HomePageProps) {
  const user = await getCurrentUser();

  if (user) {
    const endlessData = await getEndlessSortingData(user.id);
    return (
      <div className="min-h-screen">
        <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
        <main className="mx-auto max-w-6xl px-6 py-8">
          <EndlessArena initialData={endlessData} />
        </main>
      </div>
    );
  }

  const params = await searchParams;
  const authErrorMessage = params.authError
    ? (AUTH_ERROR_MESSAGES[params.authError] ?? "Authentication with MyAnimeList failed.")
    : null;

  return (
    <main className="mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-6 py-12">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/20 text-primary ring-1 ring-primary/40">
            <Swords className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-wide text-foreground">
              MAL Pairwise Ranker
            </p>
            <p className="text-xs text-muted-foreground">Exhaustive Head-to-Head Anime Sorting</p>
          </div>
        </div>
        <Badge variant="outline">Zero-Cost • MAL API v2</Badge>
      </header>

      <section className="my-16 grid gap-10 lg:grid-cols-12 lg:items-center">
        <div className="space-y-6 lg:col-span-7">
          <Badge>Built for MyAnimeList Collectors</Badge>
          <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
            MAL Pairwise Ranker
          </h1>
          <p className="max-w-2xl text-lg leading-relaxed text-muted-foreground">
            Break every tie in your MyAnimeList scores. Sync all of your scored anime, slice them
            into dynamic filtered collections, and sort each list independently through fast,
            resumable head-to-head matchups.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Button asChild size="lg">
              <a href="/api/auth/mal">
                Connect to MAL
                <ArrowRight className="h-4 w-4" />
              </a>
            </Button>
          </div>
          {authErrorMessage ? (
            <div
              role="alert"
              className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-red-200"
            >
              {authErrorMessage}
            </div>
          ) : null}
        </div>

        <div className="grid gap-4 lg:col-span-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Layers className="h-4 w-4 text-primary" />
                Isolated Dynamic Collections
              </CardTitle>
              <CardDescription>
                Create unlimited lists by MAL score, studio, genre, or release season. Every
                collection keeps its own isolated ranking state.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Swords className="h-4 w-4 text-primary" />
                Exhaustive All-Pairs Engine
              </CardTitle>
              <CardDescription>
                Compare every combination head-to-head using click or keyboard shortcuts (← / → / Z
                to undo), with automatic persistence after every pick.
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Encrypted MAL OAuth2 PKCE
              </CardTitle>
              <CardDescription>
                Official MAL API v2 OAuth2 login with AES-256-GCM encrypted tokens and HTTP-only
                session cookies.
              </CardDescription>
            </CardHeader>
          </Card>
        </div>
      </section>

      <footer className="border-t border-border/60 pt-6 text-xs text-muted-foreground">
        Zero-cost full-stack Next.js + Prisma + Supabase application.
      </footer>
    </main>
  );
}
