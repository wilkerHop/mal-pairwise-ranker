import { notFound, redirect } from "next/navigation";
import { ConstellationView } from "@/components/collections/constellation-view";
import { AppNavbar } from "@/components/layout/app-navbar";
import { getCurrentUser } from "@/server/auth";
import {
  CollectionNotFoundError,
  getCollectionWithDetails,
} from "@/server/collections/service";

export const dynamic = "force-dynamic";

interface ConstellationPageProps {
  params: Promise<{ id: string }>;
}

export default async function ConstellationPage({ params }: ConstellationPageProps) {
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
      <main className="mx-auto max-w-7xl px-6 py-10">
        <ConstellationView collection={collection} />
      </main>
    </div>
  );
}
