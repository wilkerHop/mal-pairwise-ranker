import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppNavbar } from "@/components/layout/app-navbar";
import { PageLoadingSkeleton } from "@/components/layout/page-loading-skeleton";
import { ProfileStatsView } from "@/components/profile/profile-stats-view";
import { isProfileCooldownBypassed } from "@/lib/profile/dev-cooldown";
import { getCurrentUserBasic, isCurrentSessionDevPreview } from "@/server/auth";
import { getOrAutoRefreshProfileSnapshot } from "@/server/profile/snapshot";

export const dynamic = "force-dynamic";

async function ProfileStreamContent({
  userId,
  devModeBypass,
}: {
  userId: string;
  devModeBypass: boolean;
}) {
  const snapshot = await getOrAutoRefreshProfileSnapshot(userId, { devModeBypass });
  if (!snapshot) {
    redirect("/");
  }

  return <ProfileStatsView mode="owner" initialSnapshot={snapshot} viewerIsSignedIn />;
}

export default async function ProfilePage() {
  const user = await getCurrentUserBasic();
  if (!user) {
    redirect("/");
  }

  const hdrs = await headers();
  const requestHost = hdrs.get("x-forwarded-host") ?? hdrs.get("host");
  const isDevPreviewSession = await isCurrentSessionDevPreview();
  const devModeBypass = isProfileCooldownBypassed(process.env, requestHost, isDevPreviewSession);

  return (
    <div className="min-h-screen w-full max-w-full">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto w-full max-w-6xl px-3 py-5 pb-24 sm:px-6 sm:py-10 md:pb-10">
        <Suspense fallback={<PageLoadingSkeleton variant="profile" />}>
          <ProfileStreamContent userId={user.id} devModeBypass={devModeBypass} />
        </Suspense>
      </main>
    </div>
  );
}
