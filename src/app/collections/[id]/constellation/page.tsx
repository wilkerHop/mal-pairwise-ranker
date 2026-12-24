import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import {
  ConstellationWorkspace,
  type ConstellationCollectionOption,
} from "@/components/constellation";
import { AppNavbar } from "@/components/layout/app-navbar";
import { PageLoadingSkeleton } from "@/components/layout/page-loading-skeleton";
import { getCurrentUserBasic } from "@/server/auth";
import {
  CollectionNotFoundError,
  getCollectionHistoryDetails,
  listUserCollections,
} from "@/server/collections/service";

export const dynamic = "force-dynamic";

interface ConstellationPageProps {
  params: Promise<{ id: string }>;
}

async function ConstellationStream({
  userId,
  collectionId,
}: {
  userId: string;
  collectionId: string;
}) {
  let collection;
  let summaries;
  try {
    [collection, summaries] = await Promise.all([
      getCollectionHistoryDetails(userId, collectionId),
      listUserCollections(userId),
    ]);
  } catch (error) {
    if (error instanceof CollectionNotFoundError) {
      notFound();
    }
    throw error;
  }

  const options: ConstellationCollectionOption[] = summaries.map((s) => ({
    id: s.id,
    name: s.name,
    itemCount: s.itemCount,
    completedPairs: s.progress.completed,
    totalPairs: s.progress.total,
    isBasicRating: s.isBasicRating,
  }));

  return (
    <ConstellationWorkspace
      initialCollection={collection}
      collections={options}
      routeMode="collection"
    />
  );
}

export default async function ConstellationPage({ params }: ConstellationPageProps) {
  const user = await getCurrentUserBasic();
  if (!user) {
    redirect("/");
  }

  const { id } = await params;

  return (
    <div className="min-h-screen">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto max-w-7xl px-3 py-4 pb-24 sm:px-6 sm:py-8 md:pb-10">
        <Suspense fallback={<PageLoadingSkeleton title="Loading Constellation..." cards={2} />}>
          <ConstellationStream userId={user.id} collectionId={id} />
        </Suspense>
      </main>
    </div>
  );
}
