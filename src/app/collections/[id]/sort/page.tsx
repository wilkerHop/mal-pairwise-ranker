import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { AppNavbar } from "@/components/layout/app-navbar";
import { PageLoadingSkeleton } from "@/components/layout/page-loading-skeleton";
import { PairwiseArena } from "@/components/sorting/pairwise-arena";
import { getCurrentUserBasic } from "@/server/auth";
import {
  CollectionNotFoundError,
  getCollectionWithDetails,
} from "@/server/collections/service";

export const dynamic = "force-dynamic";

interface SortCollectionPageProps {
  params: Promise<{ id: string }>;
}

async function SortCollectionStream({
  userId,
  collectionId,
}: {
  userId: string;
  collectionId: string;
}) {
  let collection;
  try {
    collection = await getCollectionWithDetails(userId, collectionId);
  } catch (error) {
    if (error instanceof CollectionNotFoundError) {
      notFound();
    }
    throw error;
  }

  return <PairwiseArena initialCollection={collection} />;
}

export default async function SortCollectionPage({ params }: SortCollectionPageProps) {
  const user = await getCurrentUserBasic();
  if (!user) {
    redirect("/");
  }

  const { id } = await params;

  return (
    <div className="flex h-dvh w-full max-w-full flex-col overflow-hidden md:block md:h-auto md:min-h-screen md:overflow-visible">
      <div className="hidden md:block">
        <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      </div>
      <main className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden px-2 py-1.5 md:block md:overflow-visible md:px-6 md:py-8 md:pb-28">
        <Suspense fallback={<PageLoadingSkeleton variant="arena" />}>
          <SortCollectionStream userId={user.id} collectionId={id} />
        </Suspense>
      </main>
    </div>
  );
}
