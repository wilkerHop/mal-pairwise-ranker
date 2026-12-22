import { notFound, redirect } from "next/navigation";
import { RankedListView } from "@/components/collections/ranked-list-view";
import { getSessionUserId } from "@/server/auth";
import {
  CollectionNotFoundError,
  getCollectionWithDetails,
} from "@/server/collections/service";

export const dynamic = "force-dynamic";

interface CollectionDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function CollectionDetailPage({ params }: CollectionDetailPageProps) {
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
    <main className="mx-auto min-h-screen max-w-5xl px-6 py-10">
      <RankedListView initialCollection={collection} />
    </main>
  );
}
