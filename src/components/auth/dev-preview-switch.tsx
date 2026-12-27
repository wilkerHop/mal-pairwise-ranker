"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronUp, FlaskConical, LogOut, ShieldAlert, User } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface DevPreviewUserOption {
  malUsername: string;
  avatarUrl: string | null;
  animeCount: number;
  collectionCount: number;
}

interface DevPreviewStateResponse {
  enabled: boolean;
  activeUsername: string | null;
  isDevPreviewSession: boolean;
  users: DevPreviewUserOption[];
}

export function DevPreviewLandingCard({
  users,
}: {
  users: readonly DevPreviewUserOption[];
}) {
  const router = useRouter();
  const [selectedUsername, setSelectedUsername] = useState<string>(users[0]?.malUsername ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (users.length === 0) {
    return null;
  }

  async function handleEnableDevPreview() {
    if (!selectedUsername || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/dev-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: selectedUsername }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Could not enable Preview Dev Mode.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while activating Preview Dev Mode.");
    } finally {
      setLoading(false);
    }
  }

  const selected = users.find((u) => u.malUsername === selectedUsername) ?? users[0];

  return (
    <div
      data-testid="dev-preview-landing-card"
      className="mt-4 rounded-[2px] border-[3px] border-black bg-[#00F0FF] p-4 shadow-[5px_5px_0px_#000000]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 shrink-0 text-black" />
          <p className="font-display text-xs uppercase tracking-wide text-black">
            Preview Developer Mode
          </p>
        </div>
        <Badge variant="outline" className="bg-white text-[10px]">
          Isolated Preview DB
        </Badge>
      </div>
      <p className="mt-1.5 font-mono text-[11px] font-bold leading-snug text-black">
        MAL OAuth requires fixed callback URLs, so preview deploys let allowlisted developers sign
        in using an isolated preview database separate from production (destructive reset &amp; MAL
        token sync stay locked).
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor="dev-preview-user-select" className="sr-only">
          Select developer MAL user
        </label>
        <select
          id="dev-preview-user-select"
          data-testid="dev-preview-user-select"
          value={selectedUsername}
          onChange={(e) => setSelectedUsername(e.target.value)}
          disabled={loading}
          className="h-10 min-w-[160px] rounded-[2px] border-2 border-black bg-white px-2.5 font-mono text-xs font-bold text-black shadow-[2px_2px_0px_#000000]"
        >
          {users.map((u) => (
            <option key={u.malUsername} value={u.malUsername}>
              {u.malUsername} ({u.animeCount} anime)
            </option>
          ))}
        </select>

        <Button
          type="button"
          onClick={handleEnableDevPreview}
          disabled={loading || !selectedUsername}
          data-testid="dev-preview-enter-button"
          className="h-10 border-2 border-black bg-[#FFE600] px-4 font-mono text-xs font-bold uppercase text-black shadow-[3px_3px_0px_#000000]"
        >
          <User className="h-3.5 w-3.5" />
          {loading ? "Entering…" : `Enter as ${selected?.malUsername ?? selectedUsername}`}
        </Button>
      </div>

      {error ? (
        <p className="mt-2 font-mono text-[11px] font-bold text-[#FF2E93]">{error}</p>
      ) : null}
    </div>
  );
}

/**
 * Persistent discreet floating Preview Dev Mode switcher mounted ONLY on Preview deployments
 * (never rendered in Production). Lets developers toggle Preview Dev Mode ON/OFF or switch
 * allowlisted developer MAL accounts from any route.
 */
export function DevPreviewFloatingSwitch() {
  const router = useRouter();
  const [state, setState] = useState<DevPreviewStateResponse | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch("/api/auth/dev-preview", { cache: "no-store" });
        if (!res.ok || !active) return;
        const data = (await res.json()) as DevPreviewStateResponse;
        if (active && data.enabled) {
          setState(data);
        }
      } catch {
        // Silently ignore if disabled
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (!state || !state.enabled || state.users.length === 0) {
    return null;
  }

  async function handleSwitchUser(username: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/dev-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(data.error ?? "Failed to switch developer preview user.");
        return;
      }
      setState((prev) =>
        prev ? { ...prev, activeUsername: username, isDevPreviewSession: true } : prev
      );
      setExpanded(false);
      router.refresh();
    } catch {
      setError("Network error while switching developer preview user.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisableDevPreview() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fetch("/api/auth/dev-preview", { method: "DELETE" });
      setState((prev) =>
        prev ? { ...prev, activeUsername: null, isDevPreviewSession: false } : prev
      );
      setExpanded(false);
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while turning off Preview Dev Mode.");
    } finally {
      setBusy(false);
    }
  }

  const isOn = state.isDevPreviewSession && Boolean(state.activeUsername);

  return (
    <div
      data-testid="dev-preview-floating-switch"
      className="fixed bottom-16 left-2 z-50 max-w-[calc(100vw-16px)] md:bottom-3 md:left-3"
    >
      {expanded ? (
        <div className="mb-1.5 w-[270px] max-w-full rounded-[2px] border-[3px] border-black bg-white p-3 shadow-[5px_5px_0px_#000000]">
          <div className="flex items-center justify-between gap-2 border-b-2 border-black pb-2">
            <span className="inline-flex items-center gap-1.5 font-display text-[11px] uppercase text-black">
              <FlaskConical className="h-3.5 w-3.5 shrink-0" />
              Preview Dev Switch
            </span>
            <Badge variant={isOn ? "success" : "outline"} className="text-[10px]">
              {isOn ? "ON" : "OFF"}
            </Badge>
          </div>

          <p className="mt-2 flex items-start gap-1.5 font-mono text-[10px] font-bold leading-snug text-[#3F3F46]">
            <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0 text-black" />
            <span>Isolated preview DB accounts only. Never connected to production.</span>
          </p>

          <div className="mt-2.5 space-y-1.5">
            {state.users.map((u) => {
              const isSelected =
                isOn && state.activeUsername?.toLowerCase() === u.malUsername.toLowerCase();
              return (
                <button
                  key={u.malUsername}
                  type="button"
                  disabled={busy}
                  onClick={() => handleSwitchUser(u.malUsername)}
                  className={`flex w-full items-center justify-between gap-2 rounded-[2px] border-2 border-black px-2.5 py-1.5 text-left font-mono text-[11px] font-bold transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[#FFE600] text-black shadow-[2px_2px_0px_#000000]"
                      : "bg-[#F4F0EA] text-black hover:bg-[#00F0FF]"
                  }`}
                >
                  <span className="truncate">{u.malUsername}</span>
                  <span className="shrink-0 text-[10px] opacity-80">{u.animeCount} anime</span>
                </button>
              );
            })}
          </div>

          {isOn ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={handleDisableDevPreview}
              className="mt-2.5 w-full font-mono text-[10px] font-bold uppercase"
            >
              <LogOut className="h-3 w-3" />
              Turn Off Dev Preview
            </Button>
          ) : null}

          {error ? (
            <p className="mt-2 font-mono text-[10px] font-bold text-[#FF2E93]">{error}</p>
          ) : null}
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        aria-label="Toggle Preview Developer Mode switcher"
        data-testid="dev-preview-pill-trigger"
        className={`inline-flex items-center gap-1.5 rounded-[2px] border-2 border-black px-2.5 py-1 font-mono text-[10px] font-bold uppercase shadow-[3px_3px_0px_#000000] transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none cursor-pointer ${
          isOn ? "bg-[#FF2E93] text-white" : "bg-[#00F0FF] text-black"
        }`}
      >
        <FlaskConical className="h-3 w-3 shrink-0" />
        <span>{isOn ? `DEV: ${state.activeUsername}` : "DEV PREVIEW"}</span>
        {expanded ? <ChevronDown className="h-3 w-3" /> : <ChevronUp className="h-3 w-3" />}
      </button>
    </div>
  );
}
