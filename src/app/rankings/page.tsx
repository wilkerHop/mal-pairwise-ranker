import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppNavbar } from "@/components/layout/app-navbar";
import { PageLoadingSkeleton } from "@/components/layout/page-loading-skeleton";
import { GlobalRankingsView } from "@/components/rankings/global-rankings-view";
import { getCurrentUserBasic } from "@/server/auth";
import { getGlobalTierRankings } from "@/server/collections/service";

export const dynamic = "force-dynamic";

async function RankingsStreamContent({
  userId,
  username,
}: {
  userId: string;
  username: string;
}) {
  const tiers = await getGlobalTierRankings(userId);
  return <GlobalRankingsView username={username} tiers={tiers} />;
}

export default async function GlobalRankingsPage() {
  const user = await getCurrentUserBasic();
  if (!user) {
    redirect("/");
  }

  return (
    <div className="min-h-screen">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto max-w-6xl px-3 py-5 pb-24 sm:px-6 sm:py-10 md:pb-10">
        <Suspense fallback={<PageLoadingSkeleton variant="list" />}>
          <RankingsStreamContent userId={user.id} username={user.malUsername} />
        </Suspense>
      </main>
    </div>
  );
}
