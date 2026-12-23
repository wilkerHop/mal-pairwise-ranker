import { Suspense } from "react";
import { redirect } from "next/navigation";
import { AppNavbar } from "@/components/layout/app-navbar";
import { PageLoadingSkeleton } from "@/components/layout/page-loading-skeleton";
import { ProfileStatsView } from "@/components/profile/profile-stats-view";
import { getCurrentUserBasic } from "@/server/auth";
import { getUserProfileStats } from "@/server/collections/service";

export const dynamic = "force-dynamic";

async function ProfileStreamContent({
  userId,
  username,
  avatarUrl,
  excludeHentai,
}: {
  userId: string;
  username: string;
  avatarUrl: string | null;
  excludeHentai: boolean;
}) {
  const stats = await getUserProfileStats(userId, excludeHentai);
  return (
    <ProfileStatsView
      username={username}
      avatarUrl={avatarUrl}
      excludeHentai={excludeHentai}
      stats={stats}
    />
  );
}

export default async function ProfilePage() {
  const user = await getCurrentUserBasic();
  if (!user) {
    redirect("/");
  }

  return (
    <div className="min-h-screen w-full max-w-full">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto w-full max-w-6xl px-3 py-5 pb-24 sm:px-6 sm:py-10 md:pb-10">
        <Suspense fallback={<PageLoadingSkeleton variant="profile" />}>
          <ProfileStreamContent
            userId={user.id}
            username={user.malUsername}
            avatarUrl={user.avatarUrl}
            excludeHentai={user.excludeHentai}
          />
        </Suspense>
      </main>
    </div>
  );
}
