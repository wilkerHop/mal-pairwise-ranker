"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

interface SyncActionsProps {
  initialSyncedAt: string | null;
}

export function SyncActions({ initialSyncedAt }: SyncActionsProps) {
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(
    initialSyncedAt ? `Last synced ${new Date(initialSyncedAt).toLocaleString()}` : null
  );

  async function handleSync() {
    setSyncing(true);
    setStatusMessage(null);
    try {
      const response = await fetch("/api/mal/sync", { method: "POST" });
      const data = (await response.json()) as {
        syncedCount?: number;
        removedCount?: number;
        collectionsCreated?: number;
        error?: string;
      };
      if (!response.ok) {
        setStatusMessage(data.error ?? "Sync failed");
        return;
      }
      const createdSuffix =
        data.collectionsCreated && data.collectionsCreated > 0
          ? ` • ${data.collectionsCreated} rating collections created`
          : "";
      setStatusMessage(`Synced ${data.syncedCount ?? 0} scored anime from MAL${createdSuffix}`);
      router.refresh();
    } catch {
      setStatusMessage("Network error while syncing from MAL");
    } finally {
      setSyncing(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {statusMessage ? (
        <span className="text-xs text-muted-foreground" data-testid="sync-status">
          {statusMessage}
        </span>
      ) : null}
      <Button variant="secondary" size="sm" onClick={handleSync} disabled={syncing}>
        <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
        {syncing ? "Syncing..." : "Sync from MAL"}
      </Button>
      <Button variant="outline" size="sm" onClick={handleLogout}>
        <LogOut className="h-4 w-4" />
        Sign out
      </Button>
    </div>
  );
}
