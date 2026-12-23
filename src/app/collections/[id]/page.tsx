import { notFound, redirect } from "next/navigation";
import { RankedListView } from "@/components/collections/ranked-list-view";
import { AppNavbar } from "@/components/layout/app-navbar";
import { getCurrentUser } from "@/server/auth";
import {
  CollectionNotFoundError,
  getCollectionWithDetails,
} from "@/server/collections/service";

export const dynamic = "force-dynamic";

interface CollectionDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function CollectionDetailPage({ params }: CollectionDetailPageProps) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/");
  }

  const { id } = await params;

  let collection;
  try {
    collection = await getCollectionWithDetails(user.id, id);
  } catch (error) {
    if (error instanceof CollectionNotFoundError) {
      notFound();
    }
    throw error;
  }

  return (
    <div className="min-h-screen">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto max-w-5xl px-3 py-5 pb-24 sm:px-6 sm:py-10 md:pb-10">
        <RankedListView initialCollection={collection} />
      </main>
    </div>
  );
}
