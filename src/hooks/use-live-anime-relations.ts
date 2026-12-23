"use client";

import { useEffect, useRef, useState } from "react";
import type { AnimeCardDTO } from "@/server/collections/service";

interface LiveRelationsResponse {
  relations?: Record<string, string | null>;
}

const MAX_ATTEMPTS_PER_ENTRY = 2;

/**
 * Lazily resolves MAL relation descriptions on demand for the currently visible and
 * upcoming comparison cards whenever they haven't been checked against MAL yet
 * (`relationChecked === false`).
 *
 * Keeps in-flight responses alive across card advances (only ignoring updates after
 * component unmount) so fast sorting never discards resolved relations, and allows
 * bounded retries if a transient error or rate limit skips an entry.
 */
export function useLiveAnimeRelations(
  upcomingEntryIds: readonly string[],
  animeById: ReadonlyMap<string, AnimeCardDTO>,
  enabled = true
): Record<string, string | null> {
  const [resolvedById, setResolvedById] = useState<Record<string, string | null>>({});
  const inFlightIdsRef = useRef<Set<string>>(new Set());
  const attemptsByIdRef = useRef<Map<string, number>>(new Map());
  const resolvedIdsRef = useRef<Set<string>>(new Set());
  const mountedRef = useRef(true);
  const animeByIdRef = useRef(animeById);
  const upcomingIdsRef = useRef(upcomingEntryIds);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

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
      if (inFlightIdsRef.current.has(id) || resolvedIdsRef.current.has(id)) {
        continue;
      }
      const attempts = attemptsByIdRef.current.get(id) ?? 0;
      if (attempts >= MAX_ATTEMPTS_PER_ENTRY) {
        continue;
      }
      const entry = currentAnimeMap.get(id);
      if (!entry || entry.relationChecked) {
        continue;
      }
      inFlightIdsRef.current.add(id);
      attemptsByIdRef.current.set(id, attempts + 1);
      toFetch.push(id);
      if (toFetch.length >= 8) {
        break;
      }
    }

    if (toFetch.length === 0) {
      return;
    }

    void (async () => {
      try {
        const res = await fetch("/api/anime/relations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ animeEntryIds: toFetch }),
        });
        if (!res.ok || !mountedRef.current) {
          return;
        }
        const data = (await res.json()) as LiveRelationsResponse;
        if (!mountedRef.current || !data.relations) {
          return;
        }
        const entries = Object.entries(data.relations);
        if (entries.length === 0) {
          return;
        }
        for (const [id] of entries) {
          resolvedIdsRef.current.add(id);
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
      } finally {
        for (const id of toFetch) {
          inFlightIdsRef.current.delete(id);
        }
      }
    })();
  }, [enabled, upcomingKey]);

  return resolvedById;
}
