import { notFound, redirect } from "next/navigation";
import { PairwiseArena } from "@/components/sorting/pairwise-arena";
import { getSessionUserId } from "@/server/auth";
import {
  CollectionNotFoundError,
  getCollectionWithDetails,
} from "@/server/collections/service";

export const dynamic = "force-dynamic";

interface SortCollectionPageProps {
  params: Promise<{ id: string }>;
}

export default async function SortCollectionPage({ params }: SortCollectionPageProps) {
  const userId = await getSessionUserId();
  if (!userId) {
    redirect("/");
  }

  const { id } = await params;

  let collection;
  try {
    collection = await getCollectionWithDetails(userId, id);
  } catch (error) {
    if (error instanceof CollectionNotFoundError) {
      notFound();
    }
    throw error;
  }

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-6 py-10">
      <PairwiseArena initialCollection={collection} />
    </main>
  );
}
