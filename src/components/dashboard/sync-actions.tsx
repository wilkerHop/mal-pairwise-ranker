"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

interface SyncActionsProps {
  initialSyncedAt: string | null;
}

export function SyncActions({ initialSyncedAt }: SyncActionsProps) {
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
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

  async function handleClearUserData() {
    setClearing(true);
    setStatusMessage(null);
    try {
      const response = await fetch("/api/user/reset-data", { method: "POST" });
      const data = (await response.json()) as {
        preservedEntries?: number;
        recreatedCollections?: number;
        error?: string;
      };
      if (!response.ok) {
        setStatusMessage(data.error ?? "Could not clear user data");
        return;
      }
      setConfirmClear(false);
      setStatusMessage(
        `Cleared rankings & collections • Kept ${data.preservedEntries ?? 0} anime entries`
      );
      router.refresh();
    } catch {
      setStatusMessage("Network error while clearing user data");
    } finally {
      setClearing(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {statusMessage ? (
        <span className="font-mono text-xs font-bold text-[#3F3F46]" data-testid="sync-status">
          {statusMessage}
        </span>
      ) : null}
      <Button variant="secondary" size="sm" onClick={handleSync} disabled={syncing || clearing}>
        <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
        {syncing ? "Syncing..." : "Sync from MAL"}
      </Button>
      {confirmClear ? (
        <div className="flex items-center gap-1.5">
          <Button
            variant="destructive"
            size="sm"
            onClick={() => void handleClearUserData()}
            disabled={clearing}
            data-testid="confirm-clear-user-data"
          >
            {clearing ? "Clearing..." : "Confirm Reset (Keeps Entries)"}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setConfirmClear(false)}
            disabled={clearing}
          >
            Cancel
          </Button>
        </div>
      ) : (
        <Button
          variant="outline"
          size="sm"
          onClick={() => setConfirmClear(true)}
          disabled={syncing || clearing}
          data-testid="clear-user-data-button"
        >
          <Trash2 className="h-4 w-4" />
          Clear Data
        </Button>
      )}
      <Button variant="outline" size="sm" onClick={handleLogout} disabled={clearing}>
        <LogOut className="h-4 w-4" />
        Sign out
      </Button>
    </div>
  );
}
