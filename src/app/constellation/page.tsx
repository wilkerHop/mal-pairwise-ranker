import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Layers, Sparkles } from "lucide-react";
import {
  ConstellationWorkspace,
  type ConstellationCollectionOption,
} from "@/components/constellation";
import { AppNavbar } from "@/components/layout/app-navbar";
import { PageLoadingSkeleton } from "@/components/layout/page-loading-skeleton";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUserBasic } from "@/server/auth";
import {
  getCollectionHistoryDetails,
  listUserCollections,
} from "@/server/collections/service";

export const dynamic = "force-dynamic";

interface StandaloneConstellationPageProps {
  searchParams: Promise<{ collection?: string }>;
}

async function StandaloneConstellationStream({
  userId,
  requestedCollectionId,
}: {
  userId: string;
  requestedCollectionId?: string;
}) {
  const summaries = await listUserCollections(userId);
  if (summaries.length === 0) {
    return (
      <Card className="mx-auto max-w-xl">
        <CardHeader className="border-b-[3px] border-black bg-[#FFE600]">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Sparkles className="h-5 w-5" />
            Constellation Graph
          </CardTitle>
          <CardDescription className="font-mono text-xs font-bold text-black/80">
            No collections available yet.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 pt-5">
          <p className="text-sm font-medium text-[#3F3F46]">
            Sync your scored anime from MyAnimeList or create a custom collection first to explore
            your pairwise comparison constellation.
          </p>
          <Button asChild>
            <Link href="/dashboard">
              <Layers className="h-4 w-4" />
              Open Collections Dashboard
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const options: ConstellationCollectionOption[] = summaries.map((s) => ({
    id: s.id,
    name: s.name,
    itemCount: s.itemCount,
    completedPairs: s.progress.completed,
    totalPairs: s.progress.total,
    isBasicRating: s.isBasicRating,
  }));

  const requestedMatch = requestedCollectionId
    ? summaries.find((s) => s.id === requestedCollectionId)
    : undefined;

  // Prefer requested collection, then the collection with the most comparisons, then largest collection
  const defaultCollection =
    requestedMatch ??
    [...summaries].sort((a, b) => {
      if (b.progress.completed !== a.progress.completed) {
        return b.progress.completed - a.progress.completed;
      }
      return b.itemCount - a.itemCount;
    })[0]!;

  const detail = await getCollectionHistoryDetails(userId, defaultCollection.id);

  return (
    <ConstellationWorkspace
      initialCollection={detail}
      collections={options}
      routeMode="standalone"
    />
  );
}

export default async function StandaloneConstellationPage({
  searchParams,
}: StandaloneConstellationPageProps) {
  const user = await getCurrentUserBasic();
  if (!user) {
    redirect("/");
  }

  const { collection } = await searchParams;

  return (
    <div className="min-h-screen">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto max-w-7xl px-3 py-4 pb-24 sm:px-6 sm:py-8 md:pb-10">
        <Suspense fallback={<PageLoadingSkeleton title="Loading Constellation..." cards={2} />}>
          <StandaloneConstellationStream
            userId={user.id}
            requestedCollectionId={collection}
          />
        </Suspense>
      </main>
    </div>
  );
}
