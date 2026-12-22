import { redirect } from "next/navigation";
import { AppNavbar } from "@/components/layout/app-navbar";
import { SettingsView } from "@/components/settings/settings-view";
import { getCurrentUser } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/");
  }

  return (
    <div className="min-h-screen">
      <AppNavbar user={{ malUsername: user.malUsername, avatarUrl: user.avatarUrl }} />
      <main className="mx-auto max-w-4xl px-6 py-10">
        <SettingsView
          username={user.malUsername}
          avatarUrl={user.avatarUrl}
          syncedAnimeCount={user._count.animeEntries}
          collectionCount={user._count.collections}
          initialSyncedAt={user.lastSyncedAt ? user.lastSyncedAt.toISOString() : null}
          initialExcludeHentai={user.excludeHentai}
        />
      </main>
    </div>
  );
}
