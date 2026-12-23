import { redirect } from "next/navigation";
import { AppNavbar } from "@/components/layout/app-navbar";
import { ProfileStatsView } from "@/components/profile/profile-stats-view";
import { getCurrentUserBasic } from "@/server/auth";
import { getUserProfileStats } from "@/server/collections/service";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await getCurrentUserBasic();
  if (!user) {
    redirect("/");
  }

  const stats = await getUserProfileStats(user.id, user.excludeHentai);

  return (
    <div className="min-h-screen">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto max-w-6xl px-3 py-5 pb-24 sm:px-6 sm:py-10 md:pb-10">
        <ProfileStatsView
          username={user.malUsername}
          avatarUrl={user.avatarUrl}
          excludeHentai={user.excludeHentai}
          stats={stats}
        />
      </main>
    </div>
  );
}
