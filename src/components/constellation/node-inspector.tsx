"use client";

import { useSyncExternalStore } from "react";
import Image from "next/image";
import {
  ArrowLeftRight,
  BookOpen,
  Calendar,
  Clock,
  Crosshair,
  Film,
  Globe2,
  Layers,
  Sparkles,
  Star,
  Tv,
  X,
} from "lucide-react";
import {
  formatEpisodeCount,
  formatMediaType,
  formatReleasedSeason,
  formatSource,
  formatTotalRuntime,
} from "@/components/sorting/anime-comparison-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getJapaneseSubtitle, type JapaneseTitleMode } from "@/hooks/use-japanese-title-mode";
import type {
  ConstellationNodeRecord,
  ConstellationViewMode,
  OpponentMatchup,
} from "./types";

const DESKTOP_MEDIA_QUERY = "(min-width: 1024px)";

function subscribeDesktopQuery(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getDesktopSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return true;
  }
  return window.matchMedia(DESKTOP_MEDIA_QUERY).matches;
}

function getServerDesktopSnapshot(): boolean {
  return true;
}

interface NodeInspectorProps {
  activeNode: ConstellationNodeRecord | null;
  nodeRecordsById: ReadonlyMap<string, ConstellationNodeRecord>;
  topNodes: readonly ConstellationNodeRecord[];
  wins: readonly OpponentMatchup[];
  losses: readonly OpponentMatchup[];
  viewMode: ConstellationViewMode;
  japaneseTitleMode: JapaneseTitleMode;
  editMessage: string | null;
  onSelectNode: (nodeId: string) => void;
  onCloseInspector: () => void;
  onToggleFocusMode: () => void;
  onFlipComparison: (historyIndex: number, newWinnerId: string) => void;
}

function InspectorBody({
  activeNode,
  nodeRecordsById,
  wins,
  losses,
  viewMode,
  japaneseTitleMode,
  onSelectNode,
  onCloseInspector,
  onToggleFocusMode,
  onFlipComparison,
}: Omit<NodeInspectorProps, "topNodes" | "editMessage"> & {
  activeNode: ConstellationNodeRecord;
}) {
  const { layout, anime } = activeNode;
  const rankBadgeVariant =
    layout.rankPosition === 1
      ? "default"
      : layout.rankPosition === 2
        ? "secondary"
        : layout.rankPosition === 3
          ? "magenta"
          : "outline";

  return (
    <div className="space-y-3.5 text-xs">
      {/* Identity Row */}
      <div className="flex min-w-0 items-start gap-3">
        <div className="relative h-24 w-16 shrink-0 overflow-hidden rounded-[2px] border-2 border-black bg-[#F4F0EA] shadow-[2px_2px_0px_#000000]">
          {anime.posterUrl ? (
            <Image
              key={anime.posterUrl}
              src={anime.posterUrl}
              alt={anime.titleEn}
              fill
              unoptimized
              sizes="64px"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <Film className="h-5 w-5 text-black" />
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant={rankBadgeVariant} className="text-[11px]">
                {layout.rankPosition !== null ? `#${layout.rankPosition}` : "Uncompared"}
              </Badge>
              <Badge variant="default" className="gap-1 text-[11px]">
                <Star className="h-3 w-3 fill-black" />
                MAL {anime.meanScore != null ? anime.meanScore.toFixed(2) : "N/A"}
              </Badge>
            </div>
            <button
              type="button"
              onClick={onCloseInspector}
              aria-label="Close star inspector"
              data-testid="constellation-inspector-close"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[2px] border-2 border-black bg-[#F4F0EA] text-black hover:bg-[#FF2E93] hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <h2 className="line-clamp-2 break-words font-display text-sm uppercase leading-snug tracking-tight text-black sm:text-base">
            {anime.titleEn}
          </h2>
          <p className="truncate font-mono text-[11px] font-medium text-[#3F3F46]">
            {getJapaneseSubtitle(anime, japaneseTitleMode)}
          </p>
        </div>
      </div>

      {/* Metadata Badges */}
      <div className="flex flex-wrap gap-1 font-mono text-[10px] font-bold text-black">
        <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#00F0FF] px-1.5 py-0.5">
          <Calendar className="h-3 w-3 shrink-0" />
          {formatReleasedSeason(anime.season, anime.seasonYear)}
        </span>
        <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#F4F0EA] px-1.5 py-0.5">
          <Tv className="h-3 w-3 shrink-0" />
          {formatMediaType(anime.mediaType)}
        </span>
        <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-1.5 py-0.5">
          <BookOpen className="h-3 w-3 shrink-0" />
          {formatSource(anime.source)}
        </span>
        {formatEpisodeCount(anime.numEpisodes) ? (
          <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-1.5 py-0.5">
            <Layers className="h-3 w-3 shrink-0" />
            {formatEpisodeCount(anime.numEpisodes)}
          </span>
        ) : null}
        {formatTotalRuntime(anime.averageEpisodeDuration, anime.numEpisodes) ? (
          <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#A3E635] px-1.5 py-0.5">
            <Clock className="h-3 w-3 shrink-0" />
            {formatTotalRuntime(anime.averageEpisodeDuration, anime.numEpisodes)}
          </span>
        ) : null}
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-3 gap-1.5 rounded-[2px] border-2 border-black bg-[#F4F0EA] p-2 text-center font-mono">
        <div>
          <p className="text-[9px] font-bold uppercase text-[#3F3F46]">Record</p>
          <p className="text-xs font-bold text-black">
            {layout.wins}W–{layout.losses}L
          </p>
        </div>
        <div>
          <p className="text-[9px] font-bold uppercase text-[#3F3F46]">Win Rate</p>
          <p className="text-xs font-bold text-black">
            {layout.comparisonCount > 0 ? `${Math.round(layout.winRate * 100)}%` : "—"}
          </p>
        </div>
        <div>
          <p className="text-[9px] font-bold uppercase text-[#3F3F46]">Strength</p>
          <p className="text-xs font-bold text-black">{layout.rankScore.toFixed(1)}</p>
        </div>
      </div>

      {/* Quick Focus Neighborhood Action */}
      <Button
        type="button"
        variant={viewMode === "focus" ? "success" : "secondary"}
        size="sm"
        onClick={onToggleFocusMode}
        data-testid="inspector-focus-neighborhood"
        className="w-full"
      >
        {viewMode === "focus" ? (
          <>
            <Globe2 className="h-3.5 w-3.5" />
            Return to Full Web
          </>
        ) : (
          <>
            <Crosshair className="h-3.5 w-3.5" />
            Isolate Direct Neighborhood ({wins.length + losses.length})
          </>
        )}
      </Button>

      {/* Defeated List (Direct Comparison Editing) */}
      <div className="space-y-1.5 rounded-[2px] border-2 border-black bg-[#A3E635]/25 p-2.5">
        <p className="font-mono text-[11px] font-bold uppercase text-black">
          Defeated ({wins.length})
        </p>
        {wins.length > 0 ? (
          <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
            {wins.map((match) => {
              const opp = nodeRecordsById.get(match.opponentId);
              if (!opp) return null;
              return (
                <div
                  key={`${match.historyIndex}-${match.opponentId}`}
                  className="flex min-w-0 items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-white px-2 py-1"
                >
                  <button
                    type="button"
                    onClick={() => onSelectNode(match.opponentId)}
                    className="min-w-0 flex-1 truncate text-left text-[11px] font-bold text-black hover:underline cursor-pointer"
                  >
                    {opp.anime.titleEn}
                  </button>
                  <button
                    type="button"
                    onClick={() => onFlipComparison(match.historyIndex, match.opponentId)}
                    title={`Flip result so ${opp.anime.titleEn} wins`}
                    data-testid={`flip-constellation-${match.historyIndex}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black hover:bg-[#FFE600] cursor-pointer"
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                    Flip
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="font-mono text-[11px] text-[#3F3F46]">No wins recorded yet.</p>
        )}
      </div>

      {/* Lost To List (Direct Comparison Editing) */}
      <div className="space-y-1.5 rounded-[2px] border-2 border-black bg-[#FF2E93]/15 p-2.5">
        <p className="font-mono text-[11px] font-bold uppercase text-black">
          Lost To ({losses.length})
        </p>
        {losses.length > 0 ? (
          <div className="max-h-36 space-y-1.5 overflow-y-auto pr-0.5">
            {losses.map((match) => {
              const opp = nodeRecordsById.get(match.opponentId);
              if (!opp) return null;
              return (
                <div
                  key={`${match.historyIndex}-${match.opponentId}`}
                  className="flex min-w-0 items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-white px-2 py-1"
                >
                  <button
                    type="button"
                    onClick={() => onSelectNode(match.opponentId)}
                    className="min-w-0 flex-1 truncate text-left text-[11px] font-bold text-black hover:underline cursor-pointer"
                  >
                    {opp.anime.titleEn}
                  </button>
                  <button
                    type="button"
                    onClick={() => onFlipComparison(match.historyIndex, layout.id)}
                    title={`Flip result so ${anime.titleEn} wins`}
                    data-testid={`flip-constellation-${match.historyIndex}`}
                    className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-black hover:bg-[#FFE600] cursor-pointer"
                  >
                    <ArrowLeftRight className="h-3 w-3" />
                    Flip
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="font-mono text-[11px] text-[#3F3F46]">Undefeated so far.</p>
        )}
      </div>
    </div>
  );
}

export function NodeInspector({
  activeNode,
  nodeRecordsById,
  topNodes,
  wins,
  losses,
  viewMode,
  japaneseTitleMode,
  editMessage,
  onSelectNode,
  onCloseInspector,
  onToggleFocusMode,
  onFlipComparison,
}: NodeInspectorProps) {
  const isDesktop = useSyncExternalStore(
    subscribeDesktopQuery,
    getDesktopSnapshot,
    getServerDesktopSnapshot
  );

  if (isDesktop) {
    return (
      <div
        data-tutorial-id="constellation-inspector-panel"
        className="space-y-3 lg:col-span-4"
      >
        {editMessage ? (
          <div
            role="alert"
            className="rounded-[2px] border-2 border-black bg-[#FF2E93] px-3 py-2 font-mono text-xs font-bold text-white shadow-[3px_3px_0px_#000000]"
          >
            {editMessage}
          </div>
        ) : null}

        {activeNode ? (
          <Card data-testid="constellation-inspector" className="overflow-hidden">
            <div className="border-b-[3px] border-black bg-[#FFE600] px-4 py-2 font-mono text-[11px] font-bold uppercase text-black">
              Node Inspector
            </div>
            <CardContent className="pt-4">
              <InspectorBody
                activeNode={activeNode}
                nodeRecordsById={nodeRecordsById}
                wins={wins}
                losses={losses}
                viewMode={viewMode}
                japaneseTitleMode={japaneseTitleMode}
                onSelectNode={onSelectNode}
                onCloseInspector={onCloseInspector}
                onToggleFocusMode={onToggleFocusMode}
                onFlipComparison={onFlipComparison}
              />
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="border-b-2 border-black bg-[#FFE600] py-3">
              <CardTitle className="flex items-center gap-1.5 text-sm">
                <Sparkles className="h-4 w-4" />
                Top Stars Quick-Jump
              </CardTitle>
              <CardDescription className="font-mono text-[11px] font-bold text-black/80">
                Click any star on the canvas or pick a leader below to inspect &amp; edit matchups.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5 pt-3">
              {topNodes.length > 0 ? (
                topNodes.map((entry) => (
                  <button
                    key={entry.layout.id}
                    type="button"
                    data-testid={`constellation-quick-node-${entry.layout.id}`}
                    onClick={() => onSelectNode(entry.layout.id)}
                    className="zine-press flex w-full min-w-0 items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 py-2 text-left shadow-[2px_2px_0px_#000000] hover:bg-[#00F0FF] cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`inline-flex h-6 min-w-[28px] shrink-0 items-center justify-center rounded-[2px] border border-black px-1 font-mono text-[10px] font-bold ${
                          entry.layout.rankPosition === 1
                            ? "bg-[#FFE600] text-black"
                            : entry.layout.rankPosition === 2
                              ? "bg-[#00F0FF] text-black"
                              : entry.layout.rankPosition === 3
                                ? "bg-[#FF2E93] text-white"
                                : "bg-white text-black"
                        }`}
                      >
                        {entry.layout.rankPosition !== null ? `#${entry.layout.rankPosition}` : "—"}
                      </span>
                      <span className="truncate text-xs font-extrabold text-black">
                        {entry.anime.titleEn}
                      </span>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] font-bold text-[#3F3F46]">
                      {entry.layout.wins}W-{entry.layout.losses}L
                    </span>
                  </button>
                ))
              ) : (
                <p className="font-mono text-xs text-[#3F3F46]">
                  No anime entries in this collection yet.
                </p>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  // Mobile / Tablet (<1024px): Compact Quick-Select Strip + Slide-Up Bottom Drawer Inspector
  return (
    <>
      <div className="min-w-0 max-w-full space-y-2">
        {editMessage ? (
          <div
            role="alert"
            className="rounded-[2px] border-2 border-black bg-[#FF2E93] px-3 py-2 font-mono text-xs font-bold text-white shadow-[3px_3px_0px_#000000]"
          >
            {editMessage}
          </div>
        ) : null}

        {topNodes.length > 0 ? (
          <div className="min-w-0 rounded-[2px] border-[3px] border-black bg-white p-2.5 shadow-[4px_4px_0px_#000000]">
            <p className="mb-2 font-mono text-[10px] font-bold uppercase text-[#3F3F46]">
              Tap a star on the map or quick-inspect:
            </p>
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {topNodes.map((entry) => {
                const isSelected = activeNode?.layout.id === entry.layout.id;
                return (
                  <button
                    key={entry.layout.id}
                    type="button"
                    data-testid={`constellation-quick-node-${entry.layout.id}`}
                    onClick={() => onSelectNode(entry.layout.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-[2px] border-2 border-black px-2.5 py-1.5 font-mono text-[11px] font-bold shadow-[2px_2px_0px_#000000] cursor-pointer ${
                      isSelected ? "bg-[#A3E635] text-black" : "bg-[#F4F0EA] text-black"
                    }`}
                  >
                    <span className="rounded-[1px] border border-black bg-[#FFE600] px-1 text-[10px] text-black">
                      {entry.layout.rankPosition !== null ? `#${entry.layout.rankPosition}` : "—"}
                    </span>
                    <span className="max-w-[140px] truncate">{entry.anime.titleEn}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {activeNode ? (
        <div>
          <div
            aria-hidden="true"
            onClick={onCloseInspector}
            className="fixed inset-0 z-40 bg-black/45"
          />
          <aside
            role="dialog"
            aria-modal="false"
            aria-label={`Inspector for ${activeNode.anime.titleEn}`}
            data-testid="constellation-inspector"
            data-tutorial-id="constellation-inspector-panel"
            className="fixed inset-x-0 bottom-14 z-50 mx-auto max-h-[68dvh] w-full max-w-lg overflow-hidden rounded-t-[4px] border-x-[3px] border-t-[3px] border-black bg-white shadow-[0_-6px_0px_#000000]"
          >
            <div className="flex items-center justify-between border-b-[3px] border-black bg-[#FFE600] px-3 py-1.5 font-mono text-[11px] font-bold uppercase text-black">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5" />
                Node Inspector
              </span>
              <span className="h-1.5 w-10 rounded-full border border-black bg-black/25" />
              <span className="text-[10px]">
                {wins.length + losses.length} link{wins.length + losses.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="max-h-[calc(68dvh-38px)] overflow-y-auto p-3.5">
              <InspectorBody
                activeNode={activeNode}
                nodeRecordsById={nodeRecordsById}
                wins={wins}
                losses={losses}
                viewMode={viewMode}
                japaneseTitleMode={japaneseTitleMode}
                onSelectNode={onSelectNode}
                onCloseInspector={onCloseInspector}
                onToggleFocusMode={onToggleFocusMode}
                onFlipComparison={onFlipComparison}
              />
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}
