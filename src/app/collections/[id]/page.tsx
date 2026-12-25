import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { RankedListView } from "@/components/collections/ranked-list-view";
import { AppNavbar } from "@/components/layout/app-navbar";
import { PageLoadingSkeleton } from "@/components/layout/page-loading-skeleton";
import {
  COLLECTION_RANKED_BOTTOM_COUNT,
  COLLECTION_RANKED_TOP_COUNT,
} from "@/lib/collections/pagination";
import { getCurrentUserBasic } from "@/server/auth";
import {
  CollectionNotFoundError,
  getCollectionRankedPage,
} from "@/server/collections/service";

export const dynamic = "force-dynamic";

interface CollectionDetailPageProps {
  params: Promise<{ id: string }>;
}

async function CollectionRankedContent({
  userId,
  collectionId,
}: {
  userId: string;
  collectionId: string;
}) {
  let collection;
  try {
    collection = await getCollectionRankedPage(
      userId,
      collectionId,
      COLLECTION_RANKED_TOP_COUNT,
      COLLECTION_RANKED_BOTTOM_COUNT
    );
  } catch (error) {
    if (error instanceof CollectionNotFoundError) {
      notFound();
    }
    throw error;
  }

  return <RankedListView initialCollection={collection} />;
}

export default async function CollectionDetailPage({ params }: CollectionDetailPageProps) {
  const user = await getCurrentUserBasic();
  if (!user) {
    redirect("/");
  }

  const { id } = await params;

  return (
    <div className="min-h-screen">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto max-w-5xl px-3 py-5 pb-24 sm:px-6 sm:py-10 md:pb-10">
        <Suspense fallback={<PageLoadingSkeleton variant="list" />}>
          <CollectionRankedContent userId={user.id} collectionId={id} />
        </Suspense>
      </main>
    </div>
  );
}
