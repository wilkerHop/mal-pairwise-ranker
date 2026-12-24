"use client";

import { useMemo, useRef, useState } from "react";
import {
  Crosshair,
  Eye,
  EyeOff,
  FolderKanban,
  Globe2,
  Languages,
  Loader2,
  Search,
  Tag,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { getJapaneseSubtitle, type JapaneseTitleMode } from "@/hooks/use-japanese-title-mode";
import type {
  ConstellationCollectionOption,
  ConstellationNodeRecord,
  ConstellationViewMode,
} from "./types";

interface ConstellationToolbarProps {
  collections: readonly ConstellationCollectionOption[];
  activeCollectionId: string;
  switchingCollection: boolean;
  onSelectCollection: (collectionId: string) => void;
  nodeRecords: readonly ConstellationNodeRecord[];
  onJumpToNode: (nodeId: string) => void;
  onSearchInteract: () => void;
  viewMode: ConstellationViewMode;
  canFocus: boolean;
  onChangeViewMode: (mode: ConstellationViewMode) => void;
  showUncompared: boolean;
  onToggleUncompared: () => void;
  showLabels: boolean;
  onToggleLabels: () => void;
  japaneseTitleMode: JapaneseTitleMode;
  onToggleJapaneseTitleMode: () => void;
}

export function ConstellationToolbar({
  collections,
  activeCollectionId,
  switchingCollection,
  onSelectCollection,
  nodeRecords,
  onJumpToNode,
  onSearchInteract,
  viewMode,
  canFocus,
  onChangeViewMode,
  showUncompared,
  onToggleUncompared,
  showLabels,
  onToggleLabels,
  japaneseTitleMode,
  onToggleJapaneseTitleMode,
}: ConstellationToolbarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(0);
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const matches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list =
      q.length === 0
        ? nodeRecords.slice(0, 8)
        : nodeRecords
            .filter(
              ({ anime }) =>
                anime.titleEn.toLowerCase().includes(q) ||
                anime.titleJa.toLowerCase().includes(q) ||
                anime.titleMain.toLowerCase().includes(q)
            )
            .slice(0, 10);
    return list;
  }, [nodeRecords, searchQuery]);

  const safeHighlightIdx = Math.min(highlightedIdx, Math.max(0, matches.length - 1));

  function selectMatch(nodeId: string) {
    onJumpToNode(nodeId);
    setSearchQuery("");
    setSearchOpen(false);
    setHighlightedIdx(0);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!searchOpen && (event.key === "ArrowDown" || event.key === "Enter")) {
      setSearchOpen(true);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIdx((prev) => (matches.length === 0 ? 0 : (prev + 1) % matches.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIdx((prev) =>
        matches.length === 0 ? 0 : (prev - 1 + matches.length) % matches.length
      );
    } else if (event.key === "Enter" && matches[safeHighlightIdx]) {
      event.preventDefault();
      selectMatch(matches[safeHighlightIdx]!.layout.id);
    } else if (event.key === "Escape") {
      setSearchOpen(false);
    }
  }

  return (
    <section
      aria-label="Constellation controls"
      className="min-w-0 max-w-full space-y-2.5 rounded-[2px] border-[3px] border-black bg-white p-3 shadow-[4px_4px_0px_#000000] sm:p-4 sm:shadow-[5px_5px_0px_#000000]"
    >
      {/* Row 1: Collection Selector + Search/Jump Combobox */}
      <div className="grid min-w-0 grid-cols-1 gap-2.5 md:grid-cols-12">
        {/* Collection Filter Selector */}
        {collections.length > 0 ? (
          <div className="min-w-0 md:col-span-5">
            <label
              htmlFor="constellation-collection-select"
              className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#3F3F46]"
            >
              <FolderKanban className="h-3 w-3 shrink-0" />
              <span>Collection</span>
              {switchingCollection ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
            </label>
            <select
              id="constellation-collection-select"
              data-testid="constellation-collection-select"
              value={activeCollectionId}
              disabled={switchingCollection}
              onChange={(e) => onSelectCollection(e.target.value)}
              className="h-10 w-full min-w-0 truncate rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2.5 font-mono text-xs font-bold text-black shadow-[2px_2px_0px_#000000] focus:outline-none focus:ring-2 focus:ring-black disabled:opacity-60 cursor-pointer"
            >
              {collections.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.name} ({col.completedPairs}/{col.totalPairs} pairs • {col.itemCount} anime)
                </option>
              ))}
            </select>
          </div>
        ) : null}

        {/* Jump-to-Anime Combobox */}
        <div
          data-tutorial-id="constellation-search"
          className={`relative min-w-0 ${collections.length > 0 ? "md:col-span-7" : "md:col-span-12"}`}
        >
          <label
            htmlFor="constellation-search-input"
            className="mb-1 flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#3F3F46]"
          >
            <Search className="h-3 w-3 shrink-0" />
            <span>Jump to Anime Star</span>
          </label>
          <div className="relative flex items-center">
            <Input
              id="constellation-search-input"
              data-testid="constellation-search-input"
              role="combobox"
              aria-expanded={searchOpen}
              aria-controls="constellation-search-listbox"
              aria-autocomplete="list"
              value={searchQuery}
              onFocus={() => {
                if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
                setSearchOpen(true);
              }}
              onBlur={() => {
                blurTimerRef.current = setTimeout(() => setSearchOpen(false), 160);
              }}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setSearchOpen(true);
                setHighlightedIdx(0);
                onSearchInteract();
              }}
              onKeyDown={handleKeyDown}
              placeholder="Search English, Kanji, or Romaji title..."
              className="h-10 pr-8 text-xs font-bold"
            />
            {searchQuery.length > 0 ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchQuery("");
                  setSearchOpen(false);
                }}
                className="absolute right-2 inline-flex h-6 w-6 items-center justify-center rounded-[2px] border border-black bg-[#F4F0EA] text-black hover:bg-[#FFE600] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          {searchOpen && matches.length > 0 ? (
            <div
              id="constellation-search-listbox"
              role="listbox"
              data-testid="constellation-search-results"
              className="absolute inset-x-0 top-[calc(100%+4px)] z-30 max-h-64 overflow-y-auto rounded-[2px] border-[3px] border-black bg-white p-1 shadow-[4px_4px_0px_#000000]"
            >
              {matches.map((entry, idx) => {
                const isActive = idx === safeHighlightIdx;
                return (
                  <button
                    key={entry.layout.id}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    data-testid={`constellation-search-option-${entry.layout.id}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectMatch(entry.layout.id);
                    }}
                    className={`flex w-full min-w-0 items-center justify-between gap-2 rounded-[2px] border-2 px-2 py-1.5 text-left transition-colors cursor-pointer ${
                      isActive
                        ? "border-black bg-[#FFE600] text-black"
                        : "border-transparent bg-transparent text-black hover:border-black hover:bg-[#F4F0EA]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-extrabold">{entry.anime.titleEn}</p>
                      <p className="truncate font-mono text-[10px] text-[#3F3F46]">
                        {getJapaneseSubtitle(entry.anime, japaneseTitleMode)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10px] font-bold">
                      {entry.layout.compared ? (
                        <span className="rounded-[2px] border border-black bg-[#00F0FF] px-1.5 py-0.5 text-black">
                          #{entry.layout.rankPosition}
                        </span>
                      ) : (
                        <span className="rounded-[2px] border border-black bg-[#F4F0EA] px-1.5 py-0.5 text-[#3F3F46]">
                          Unplayed
                        </span>
                      )}
                      <span className="hidden text-[#3F3F46] sm:inline">
                        {entry.layout.wins}W-{entry.layout.losses}L
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>

      {/* Row 2: View Mode Segmented Toggle, Layer Controls & Compact Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-black pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* View Mode Switch (Full Web vs Focused Neighborhood) */}
          <div
            data-tutorial-id="constellation-mode-toggle"
            className="inline-flex rounded-[2px] border-2 border-black bg-[#F4F0EA] p-0.5 shadow-[2px_2px_0px_#000000]"
            role="group"
            aria-label="Graph view mode"
          >
            <button
              type="button"
              onClick={() => onChangeViewMode("full")}
              data-testid="constellation-mode-full"
              aria-pressed={viewMode === "full"}
              className={`inline-flex h-7 items-center gap-1 rounded-[1px] px-2 font-mono text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                viewMode === "full"
                  ? "bg-[#FFE600] text-black"
                  : "text-black hover:bg-white"
              }`}
            >
              <Globe2 className="h-3 w-3 shrink-0" />
              <span>Full Web</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode("focus")}
              data-testid="constellation-mode-focus"
              aria-pressed={viewMode === "focus"}
              title={
                canFocus
                  ? "Isolate the selected star's 1-hop win/loss neighborhood"
                  : "Focus top star's neighborhood"
              }
              className={`inline-flex h-7 items-center gap-1 rounded-[1px] px-2 font-mono text-[10px] font-bold uppercase transition-colors cursor-pointer ${
                viewMode === "focus"
                  ? "bg-[#A3E635] text-black"
                  : "text-black hover:bg-white"
              }`}
            >
              <Crosshair className="h-3 w-3 shrink-0" />
              <span>Focus</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onToggleUncompared}
            data-testid="constellation-toggle-uncompared"
            aria-pressed={showUncompared}
            className={`zine-press inline-flex h-8 items-center gap-1 rounded-[2px] border-2 border-black px-2 font-mono text-[10px] font-bold uppercase shadow-[2px_2px_0px_#000000] cursor-pointer ${
              showUncompared ? "bg-[#00F0FF] text-black" : "bg-white text-black"
            }`}
          >
            {showUncompared ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
            <span>Uncompared</span>
          </button>

          <button
            type="button"
            onClick={onToggleLabels}
            data-testid="constellation-toggle-labels"
            aria-pressed={showLabels}
            className={`zine-press inline-flex h-8 items-center gap-1 rounded-[2px] border-2 border-black px-2 font-mono text-[10px] font-bold uppercase shadow-[2px_2px_0px_#000000] cursor-pointer ${
              showLabels ? "bg-[#FFE600] text-black" : "bg-white text-black"
            }`}
          >
            <Tag className="h-3 w-3" />
            <span>Labels</span>
          </button>

          <button
            type="button"
            onClick={onToggleJapaneseTitleMode}
            data-testid="constellation-toggle-jp"
            className="zine-press inline-flex h-8 items-center gap-1 rounded-[2px] border-2 border-black bg-white px-2 font-mono text-[10px] font-bold uppercase text-black shadow-[2px_2px_0px_#000000] hover:bg-[#FFE600] cursor-pointer"
          >
            <Languages className="h-3 w-3" />
            <span>{japaneseTitleMode === "kanji" ? "日本語" : "Romaji"}</span>
          </button>
        </div>

        {/* Crisp Neo-Brutalist Legend */}
        <div
          aria-label="Graph legend"
          className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[10px] font-bold uppercase text-black"
        >
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-black bg-[#FFE600]" />
            Top 3
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full border-2 border-black bg-[#00F0FF]" />
            Charted
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-full border border-dashed border-black bg-[#E9E3D8]" />
            Unplayed
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-3.5 rounded-[1px] border border-black bg-[#A3E635]" />
            Beat
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="h-1.5 w-3.5 rounded-[1px] border border-black bg-[#FF2E93]" />
            Lost
          </span>
        </div>
      </div>
    </section>
  );
}
