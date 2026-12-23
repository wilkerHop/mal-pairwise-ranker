import { redirect } from "next/navigation";
import { AppNavbar } from "@/components/layout/app-navbar";
import { GlobalRankingsView } from "@/components/rankings/global-rankings-view";
import { getCurrentUserBasic } from "@/server/auth";
import { getGlobalTierRankings } from "@/server/collections/service";

export const dynamic = "force-dynamic";

export default async function GlobalRankingsPage() {
  const user = await getCurrentUserBasic();
  if (!user) {
    redirect("/");
  }

  const tiers = await getGlobalTierRankings(user.id);

  return (
    <div className="min-h-screen">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto max-w-6xl px-3 py-5 pb-24 sm:px-6 sm:py-10 md:pb-10">
        <GlobalRankingsView username={user.malUsername} tiers={tiers} />
      </main>
    </div>
  );
}
