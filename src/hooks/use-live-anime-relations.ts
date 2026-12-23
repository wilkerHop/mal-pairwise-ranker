"use client";

import { useEffect, useRef, useState } from "react";
import type { AnimeCardDTO } from "@/server/collections/service";

interface LiveRelationsResponse {
  relations?: Record<string, string | null>;
}

/**
 * Lazily resolves MAL relation descriptions on demand for the currently visible and
 * upcoming comparison cards whenever they haven't been checked against MAL yet
 * (`relationChecked === false`). Deduplicates requests per entry ID so each card is
 * fetched at most once.
 */
export function useLiveAnimeRelations(
  upcomingEntryIds: readonly string[],
  animeById: ReadonlyMap<string, AnimeCardDTO>,
  enabled = true
): Record<string, string | null> {
  const [resolvedById, setResolvedById] = useState<Record<string, string | null>>({});
  const requestedIdsRef = useRef<Set<string>>(new Set());
  const animeByIdRef = useRef(animeById);
  const upcomingIdsRef = useRef(upcomingEntryIds);

  useEffect(() => {
    animeByIdRef.current = animeById;
  }, [animeById]);

  useEffect(() => {
    upcomingIdsRef.current = upcomingEntryIds;
  }, [upcomingEntryIds]);

  const upcomingKey = upcomingEntryIds.join(",");

  useEffect(() => {
    if (!enabled || !upcomingKey) {
      return;
    }

    const currentAnimeMap = animeByIdRef.current;
    const toFetch: string[] = [];
    for (const id of upcomingIdsRef.current) {
      if (requestedIdsRef.current.has(id)) {
        continue;
      }
      const entry = currentAnimeMap.get(id);
      if (!entry || entry.relationChecked) {
        continue;
      }
      requestedIdsRef.current.add(id);
      toFetch.push(id);
      if (toFetch.length >= 8) {
        break;
      }
    }

    if (toFetch.length === 0) {
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const res = await fetch("/api/anime/relations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ animeEntryIds: toFetch }),
        });
        if (!res.ok || cancelled) {
          return;
        }
        const data = (await res.json()) as LiveRelationsResponse;
        if (cancelled || !data.relations) {
          return;
        }
        const entries = Object.entries(data.relations);
        if (entries.length === 0) {
          return;
        }
        setResolvedById((prev) => {
          let changed = false;
          const next = { ...prev };
          for (const [id, summary] of entries) {
            if (next[id] !== summary) {
              next[id] = summary;
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      } catch {
        // Non-blocking enhancement: ignore transient network errors
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [enabled, upcomingKey]);

  return resolvedById;
}
