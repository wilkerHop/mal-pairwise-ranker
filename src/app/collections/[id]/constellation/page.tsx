import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { ConstellationView } from "@/components/collections/constellation-view";
import { AppNavbar } from "@/components/layout/app-navbar";
import { PageLoadingSkeleton } from "@/components/layout/page-loading-skeleton";
import { getCurrentUserBasic } from "@/server/auth";
import {
  CollectionNotFoundError,
  getCollectionHistoryDetails,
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
  try {
    collection = await getCollectionHistoryDetails(userId, collectionId);
  } catch (error) {
    if (error instanceof CollectionNotFoundError) {
      notFound();
    }
    throw error;
  }

  return <ConstellationView collection={collection} />;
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
      <main className="mx-auto max-w-7xl px-3 py-5 pb-24 sm:px-6 sm:py-10 md:pb-10">
        <Suspense fallback={<PageLoadingSkeleton variant="list" />}>
          <ConstellationStream userId={user.id} collectionId={id} />
        </Suspense>
      </main>
    </div>
  );
}
