import { redirect } from "next/navigation";
import { AppNavbar } from "@/components/layout/app-navbar";
import { GlobalRankingsView } from "@/components/rankings/global-rankings-view";
import { getCurrentUser } from "@/server/auth";
import { getGlobalTierRankings } from "@/server/collections/service";

export const dynamic = "force-dynamic";

export default async function GlobalRankingsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/");
  }

  const tiers = await getGlobalTierRankings(user.id);

  return (
    <div className="min-h-screen">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <GlobalRankingsView username={user.malUsername} tiers={tiers} />
      </main>
    </div>
  );
}
