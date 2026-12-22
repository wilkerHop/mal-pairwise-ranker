import { notFound, redirect } from "next/navigation";
import { ConstellationView } from "@/components/collections/constellation-view";
import { getSessionUserId } from "@/server/auth";
import {
  CollectionNotFoundError,
  getCollectionWithDetails,
} from "@/server/collections/service";

export const dynamic = "force-dynamic";

interface ConstellationPageProps {
  params: Promise<{ id: string }>;
}

export default async function ConstellationPage({ params }: ConstellationPageProps) {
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
    <main className="mx-auto min-h-screen max-w-7xl px-6 py-10">
      <ConstellationView collection={collection} />
    </main>
  );
}
