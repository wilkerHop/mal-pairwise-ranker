"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowLeftRight,
  BookOpen,
  Calendar,
  Clock,
  Eye,
  EyeOff,
  Film,
  Languages,
  Layers,
  ListOrdered,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Swords,
  Tag,
  Tv,
  Undo2,
  ZoomIn,
  ZoomOut,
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
import { Input } from "@/components/ui/input";
import { computeRankings, type ComparisonRecord } from "@/core/sorting";
import { getJapaneseSubtitle, useJapaneseTitleMode } from "@/hooks/use-japanese-title-mode";
import type { AnimeCardDTO, CollectionHistoryDetailDTO } from "@/server/collections/service";

interface ConstellationViewProps {
  collection: CollectionHistoryDetailDTO;
}

interface StarNode {
  id: string;
  anime: AnimeCardDTO;
  x: number;
  y: number;
  radius: number;
  rankPosition: number | null;
  rankScore: number;
  wins: number;
  losses: number;
  comparisonCount: number;
  winRate: number;
  compared: boolean;
}

interface DirectedEdge {
  key: string;
  historyIndex: number;
  winnerId: string;
  loserId: string;
  timestamp: number;
}

interface OpponentMatchup {
  historyIndex: number;
  opponentId: string;
  timestamp: number;
}

const VIEWBOX_SIZE = 920;
const CENTER = VIEWBOX_SIZE / 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const LAYOUT_ITERATIONS = 45;
const NEIGHBOR_TARGET_DIST = 68;

function deterministicNoise(index: number, salt: number): number {
  const x = Math.sin((index + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

const BACKGROUND_STARS = Array.from({ length: 110 }, (_, idx) => ({
  id: idx,
  cx: roundCoord(deterministicNoise(idx, 1) * VIEWBOX_SIZE),
  cy: roundCoord(deterministicNoise(idx, 2) * VIEWBOX_SIZE),
  r: roundCoord(0.6 + deterministicNoise(idx, 3) * 1.4),
  opacity: roundCoord(0.12 + deterministicNoise(idx, 4) * 0.45),
}));

export function ConstellationView({ collection }: ConstellationViewProps) {
  const [history, setHistory] = useState<ComparisonRecord[]>(collection.history);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showUncompared, setShowUncompared] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [editingHistoryIndex, setEditingHistoryIndex] = useState<number | null>(null);
  const [flipUndoStack, setFlipUndoStack] = useState<
    Array<{ historyIndex: number; previousWinnerId: string; label: string }>
  >([]);
  const [editMessage, setEditMessage] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragOrigin, setDragOrigin] = useState<{
    pointerX: number;
    pointerY: number;
    panX: number;
    panY: number;
  } | null>(null);

  const { mode: japaneseTitleMode, toggleMode: toggleJapaneseTitleMode } = useJapaneseTitleMode();

  const { nodes, edges, nodesById, winsByNode, lossesByNode, comparedCount } = useMemo(() => {
    const itemIds = collection.items.map((item) => item.animeEntryId);
    const rankings = computeRankings(itemIds, history);
    const rankMap = new Map(rankings.map((r) => [r.itemId, r]));
    const animeMap = new Map<string, AnimeCardDTO>(
      collection.items.map((item) => [item.animeEntryId, item.anime])
    );

    const directedEdges: DirectedEdge[] = history.map((record, idx) => ({
      key: `${record.winnerId}->${record.loserId}-${idx}`,
      historyIndex: idx,
      winnerId: record.winnerId,
      loserId: record.loserId,
      timestamp: record.timestamp,
    }));

    const winsMap = new Map<string, OpponentMatchup[]>();
    const lossesMap = new Map<string, OpponentMatchup[]>();
    for (const edge of directedEdges) {
      const wList = winsMap.get(edge.winnerId);
      const winEntry: OpponentMatchup = {
        historyIndex: edge.historyIndex,
        opponentId: edge.loserId,
        timestamp: edge.timestamp,
      };
      if (wList) wList.push(winEntry);
      else winsMap.set(edge.winnerId, [winEntry]);

      const lList = lossesMap.get(edge.loserId);
      const lossEntry: OpponentMatchup = {
        historyIndex: edge.historyIndex,
        opponentId: edge.winnerId,
        timestamp: edge.timestamp,
      };
      if (lList) lList.push(lossEntry);
      else lossesMap.set(edge.loserId, [lossEntry]);
    }

    const comparedItems: Array<{ id: string; anime: AnimeCardDTO; rankIdx: number }> = [];
    const uncomparedItems: Array<{ id: string; anime: AnimeCardDTO }> = [];

    for (const ranked of rankings) {
      const anime = animeMap.get(ranked.itemId);
      if (!anime) {
        continue;
      }
      if (ranked.comparisonCount > 0) {
        comparedItems.push({ id: ranked.itemId, anime, rankIdx: comparedItems.length });
      } else {
        uncomparedItems.push({ id: ranked.itemId, anime });
      }
    }

    const starNodes: StarNode[] = [];
    const maxCompared = Math.max(1, comparedItems.length);
    const preferredRadiusById = new Map<string, number>();

    for (const item of comparedItems) {
      const stats = rankMap.get(item.id)!;
      const normalized = comparedItems.length === 1 ? 0 : item.rankIdx / (maxCompared - 1);
      const ringRadius = comparedItems.length === 1 ? 0 : 48 + Math.sqrt(normalized) * 265;
      preferredRadiusById.set(item.id, ringRadius);

      const angle = item.rankIdx * GOLDEN_ANGLE - Math.PI / 2;
      const x = CENTER + Math.cos(angle) * ringRadius;
      const y = CENTER + Math.sin(angle) * ringRadius;
      const radius = 5.5 + stats.winRate * 5.5 + (stats.rankPosition <= 3 ? 2.5 : 0);

      starNodes.push({
        id: item.id,
        anime: item.anime,
        x,
        y,
        radius,
        rankPosition: stats.rankPosition,
        rankScore: stats.rankScore,
        wins: stats.wins,
        losses: stats.losses,
        comparisonCount: stats.comparisonCount,
        winRate: stats.winRate,
        compared: true,
      });
    }

    const comparedLookup = new Map<string, StarNode>(starNodes.map((n) => [n.id, n]));

    // Neighbor-attraction force-directed layout:
    // Entries that lost to X are pulled tightly into X's local neighborhood while
    // preserving collision-free spacing and keeping top winners anchored near the core.
    const comparedSlice = starNodes;
    if (comparedSlice.length > 1) {
      for (let iter = 0; iter < LAYOUT_ITERATIONS; iter += 1) {
        const damping = 0.22 * (1 - iter / (LAYOUT_ITERATIONS + 10));
        const fx = new Map<string, number>();
        const fy = new Map<string, number>();
        for (const node of comparedSlice) {
          fx.set(node.id, 0);
          fy.set(node.id, 0);
        }

        // 1. Asymmetric neighbor attraction: losers pull strongly toward the winner they lost to
        for (const edge of directedEdges) {
          const winner = comparedLookup.get(edge.winnerId);
          const loser = comparedLookup.get(edge.loserId);
          if (!winner || !loser) {
            continue;
          }
          const dx = winner.x - loser.x;
          const dy = winner.y - loser.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          const delta = dist - NEIGHBOR_TARGET_DIST;
          const pull = delta * 0.14;
          const ux = dx / dist;
          const uy = dy / dist;

          // Loser moves 85% toward its winner; winner shifts only 15% so top hubs anchor clusters
          fx.set(loser.id, (fx.get(loser.id) ?? 0) + ux * pull * 0.85);
          fy.set(loser.id, (fy.get(loser.id) ?? 0) + uy * pull * 0.85);
          fx.set(winner.id, (fx.get(winner.id) ?? 0) - ux * pull * 0.15);
          fy.set(winner.id, (fy.get(winner.id) ?? 0) - uy * pull * 0.15);
        }

        // 2. Pairwise repulsion & minimum collision spacing so stars never overlap
        for (let i = 0; i < comparedSlice.length; i += 1) {
          const a = comparedSlice[i]!;
          for (let j = i + 1; j < comparedSlice.length; j += 1) {
            const b = comparedSlice[j]!;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const distSq = dx * dx + dy * dy + 0.01;
            const dist = Math.sqrt(distSq);
            const minDist = a.radius + b.radius + 26;

            let repulse = 650 / distSq;
            if (dist < minDist) {
              repulse += (minDist - dist) * 0.9;
            }
            const ux = dx / dist;
            const uy = dy / dist;

            fx.set(a.id, (fx.get(a.id) ?? 0) - ux * repulse);
            fy.set(a.id, (fy.get(a.id) ?? 0) - uy * repulse);
            fx.set(b.id, (fx.get(b.id) ?? 0) + ux * repulse);
            fy.set(b.id, (fy.get(b.id) ?? 0) + uy * repulse);
          }
        }

        // 3. Gentle radial tier anchor so higher ranks stay nearer the luminous center
        for (const node of comparedSlice) {
          const dx = node.x - CENTER;
          const dy = node.y - CENTER;
          const dist = Math.hypot(dx, dy) || 0.001;
          const targetR = preferredRadiusById.get(node.id) ?? 180;
          const radialForce = (targetR - dist) * 0.035;
          fx.set(node.id, (fx.get(node.id) ?? 0) + (dx / dist) * radialForce);
          fy.set(node.id, (fy.get(node.id) ?? 0) + (dy / dist) * radialForce);
        }

        // 4. Integrate with clamping inside viewport
        const maxOrbit = 330;
        for (const node of comparedSlice) {
          const stepX = Math.max(-28, Math.min(28, (fx.get(node.id) ?? 0) * damping));
          const stepY = Math.max(-28, Math.min(28, (fy.get(node.id) ?? 0) * damping));
          node.x += stepX;
          node.y += stepY;

          const fromCenterX = node.x - CENTER;
          const fromCenterY = node.y - CENTER;
          const distFromCenter = Math.hypot(fromCenterX, fromCenterY);
          if (distFromCenter > maxOrbit) {
            node.x = CENTER + (fromCenterX / distFromCenter) * maxOrbit;
            node.y = CENTER + (fromCenterY / distFromCenter) * maxOrbit;
          }
        }
      }
    }

    // Place uncompared stars on an outer halo ring
    const uncomparedTotal = Math.max(1, uncomparedItems.length);
    for (let i = 0; i < uncomparedItems.length; i += 1) {
      const item = uncomparedItems[i]!;
      const ringLayer = i % 2;
      const ringRadius = 370 + ringLayer * 34;
      const angle = (i / uncomparedTotal) * Math.PI * 2 - Math.PI / 2;
      starNodes.push({
        id: item.id,
        anime: item.anime,
        x: CENTER + Math.cos(angle) * ringRadius,
        y: CENTER + Math.sin(angle) * ringRadius,
        radius: 4.2,
        rankPosition: null,
        rankScore: 0,
        wins: 0,
        losses: 0,
        comparisonCount: 0,
        winRate: 0,
        compared: false,
      });
    }

    for (const node of starNodes) {
      node.x = roundCoord(node.x);
      node.y = roundCoord(node.y);
      node.radius = roundCoord(node.radius);
    }

    const nodeLookup = new Map<string, StarNode>(starNodes.map((n) => [n.id, n]));

    return {
      nodes: starNodes,
      edges: directedEdges,
      nodesById: nodeLookup,
      winsByNode: winsMap,
      lossesByNode: lossesMap,
      comparedCount: comparedItems.length,
    };
  }, [collection.items, history]);

  const activeId = selectedId ?? hoveredId;
  const activeNode = activeId ? nodesById.get(activeId) ?? null : null;
  const highlightId = hoveredId ?? selectedId;

  const visibleNodes = useMemo(
    () => (showUncompared ? nodes : nodes.filter((n) => n.compared)),
    [nodes, showUncompared]
  );

  const visibleNodeIds = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return [];
    }
    return nodes
      .filter(
        (n) =>
          n.anime.titleEn.toLowerCase().includes(q) ||
          n.anime.titleJa.toLowerCase().includes(q) ||
          n.anime.titleMain.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [nodes, searchQuery]);

  const activeWins = activeNode ? (winsByNode.get(activeNode.id) ?? []) : [];
  const activeLosses = activeNode ? (lossesByNode.get(activeNode.id) ?? []) : [];
  const connectedIds = useMemo(() => {
    if (!highlightId) {
      return null;
    }
    const set = new Set<string>([highlightId]);
    for (const item of winsByNode.get(highlightId) ?? []) {
      set.add(item.opponentId);
    }
    for (const item of lossesByNode.get(highlightId) ?? []) {
      set.add(item.opponentId);
    }
    return set;
  }, [highlightId, lossesByNode, winsByNode]);

  const defaultEdgeOpacity = edges.length > 300 ? 0.14 : edges.length > 100 ? 0.24 : 0.42;

  async function handleFlipComparison(
    historyIndex: number,
    newWinnerId: string,
    recordForUndo = true
  ) {
    const existing = history[historyIndex];
    if (!existing || existing.winnerId === newWinnerId) {
      return;
    }

    const previousWinnerId = existing.winnerId;
    const prevHistory = history;
    setEditingHistoryIndex(historyIndex);
    setEditMessage(null);

    const nextHistory: ComparisonRecord[] = history.map((rec, idx) =>
      idx === historyIndex
        ? {
            ...rec,
            winnerId: newWinnerId,
            loserId: newWinnerId === rec.leftId ? rec.rightId : rec.leftId,
          }
        : rec
    );
    setHistory(nextHistory);

    try {
      const res = await fetch(`/api/collections/${collection.id}/compare`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operations: [{ type: "edit", historyIndex, winnerAnimeEntryId: newWinnerId }],
        }),
      });
      if (!res.ok) {
        setHistory(prevHistory);
        setEditMessage("Failed to save edited comparison.");
        return;
      }
      if (recordForUndo) {
        const winnerTitle = nodesById.get(newWinnerId)?.anime.titleEn ?? "star";
        setFlipUndoStack((prev) => [
          ...prev,
          { historyIndex, previousWinnerId, label: `Flipped #${historyIndex + 1} → ${winnerTitle}` },
        ]);
        setEditMessage("Comparison flipped — constellation and rankings updated.");
      } else {
        setEditMessage("Flip undone — constellation restored.");
      }
    } catch {
      setHistory(prevHistory);
      setEditMessage("Network error while saving edited comparison.");
    } finally {
      setEditingHistoryIndex(null);
    }
  }

  async function handleUndoFlip() {
    if (flipUndoStack.length === 0) return;
    const last = flipUndoStack[flipUndoStack.length - 1]!;
    setFlipUndoStack((prev) => prev.slice(0, -1));
    await handleFlipComparison(last.historyIndex, last.previousWinnerId, false);
  }

  function focusNode(nodeId: string) {
    const target = nodesById.get(nodeId);
    if (!target) {
      return;
    }
    setSelectedId(nodeId);
    if (!target.compared && !showUncompared) {
      setShowUncompared(true);
    }
    setPan({
      x: roundCoord((CENTER - target.x) * zoom),
      y: roundCoord((CENTER - target.y) * zoom),
    });
  }

  function handleResetView() {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }

  function handlePointerDown(event: React.PointerEvent<SVGSVGElement>) {
    if ((event.target as Element).closest("[data-star-node='true']")) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragOrigin({
      pointerX: event.clientX,
      pointerY: event.clientY,
      panX: pan.x,
      panY: pan.y,
    });
  }

  function handlePointerMove(event: React.PointerEvent<SVGSVGElement>) {
    if (!dragOrigin) {
      return;
    }
    const dx = event.clientX - dragOrigin.pointerX;
    const dy = event.clientY - dragOrigin.pointerY;
    setPan({
      x: dragOrigin.panX + dx,
      y: dragOrigin.panY + dy,
    });
  }

  function handlePointerUp(event: React.PointerEvent<SVGSVGElement>) {
    if (dragOrigin) {
      event.currentTarget.releasePointerCapture(event.pointerId);
      setDragOrigin(null);
    }
  }

  function handleWheel(event: React.WheelEvent<SVGSVGElement>) {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.12 : 0.89;
    setZoom((prev) => Math.min(4, Math.max(0.5, Number((prev * factor).toFixed(3)))));
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4 rounded-[2px] border-[3px] border-black bg-white p-5 shadow-[6px_6px_0px_#000000]">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-[#3F3F46]">
            <Link href="/dashboard" className="inline-flex items-center gap-1 hover:text-black hover:underline">
              <ArrowLeft className="h-3.5 w-3.5" />
              Dashboard
            </Link>
            <span>/</span>
            <Link href={`/collections/${collection.id}`} className="hover:text-black hover:underline">
              {collection.name}
            </Link>
            <span>/</span>
            <span className="text-black">Constellation</span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="flex items-center gap-2 font-display text-2xl uppercase tracking-tight text-black sm:text-3xl">
              <Sparkles className="h-6 w-6" />
              {collection.name} Constellation
            </h1>
            <Badge variant="default">
              {edges.length} comparison{edges.length === 1 ? "" : "s"}
            </Badge>
            <Badge variant="secondary">
              {comparedCount} / {nodes.length} stars charted
            </Badge>
          </div>
          <p className="text-sm text-[#3F3F46]">
            Neighbor-clustered star map: entries that lost to a star orbit closer to it. Click any
            star to inspect or flip its comparisons directly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={toggleJapaneseTitleMode}>
            <Languages className="h-4 w-4" />
            {japaneseTitleMode === "kanji" ? "日本語 (Kanji)" : "Romaji"}
          </Button>
          {!collection.progress.isCompleted ? (
            <Button asChild size="sm">
              <Link href={`/collections/${collection.id}/sort`}>
                <Swords className="h-4 w-4" />
                {collection.progress.completed > 0 ? "Resume Sorting" : "Start Sorting"}
              </Link>
            </Button>
          ) : null}
          <Button asChild variant="outline" size="sm">
            <Link href={`/collections/${collection.id}`}>
              <ListOrdered className="h-4 w-4" />
              Ranked List
            </Link>
          </Button>
        </div>
      </header>

      {/* Main Constellation Canvas + Inspector */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Star Map (Manga Dark-Ink Starfield Panel) */}
        <Card className="overflow-hidden bg-[#060918] text-white lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-[3px] border-black bg-[#FFE600] px-4 py-2.5 font-mono text-xs font-bold text-black">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border border-black bg-amber-400" />
                Top 3
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full border border-black bg-indigo-500" />
                Charted
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full border border-black bg-slate-400" />
                Uncompared
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1 w-4 bg-emerald-600" />
                Beat
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-1 w-4 bg-rose-600" />
                Lost
              </span>
            </div>

            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={() => setShowUncompared((prev) => !prev)}
              >
                {showUncompared ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                Uncompared
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 px-2 text-[11px]"
                onClick={() => setShowLabels((prev) => !prev)}
              >
                <Tag className="h-3.5 w-3.5" />
                Labels
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => setZoom((z) => Math.min(4, Number((z * 1.25).toFixed(2))))}
                aria-label="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z * 0.8).toFixed(2))))}
                aria-label="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={handleResetView}
                aria-label="Reset view"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          <div className="relative aspect-square w-full max-h-[680px] select-none overflow-hidden bg-[radial-gradient(circle_at_50%_45%,rgba(56,74,168,0.28),rgba(8,12,28,0.96)_72%)]">
            {edges.length === 0 ? (
              <div className="pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center px-4">
                <div className="rounded-full border border-indigo-400/30 bg-black/60 px-4 py-1.5 text-xs text-indigo-200 backdrop-blur-sm">
                  No pairwise comparisons recorded yet — complete matchups to illuminate
                  constellation lines.
                </div>
              </div>
            ) : null}

            <svg
              viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
              className={`h-full w-full ${dragOrigin ? "cursor-grabbing" : "cursor-grab"}`}
              data-testid="constellation-svg"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onWheel={handleWheel}
              onClick={(e) => {
                if (!(e.target as Element).closest("[data-star-node='true']")) {
                  setSelectedId(null);
                }
              }}
            >
              <defs>
                <filter id="star-glow" x="-60%" y="-60%" width="220%" height="220%">
                  <feGaussianBlur stdDeviation="3.5" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
                <marker
                  id="arrow-neutral"
                  viewBox="0 0 10 10"
                  refX="14"
                  refY="5"
                  markerWidth="5"
                  markerHeight="5"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="rgba(165, 180, 252, 0.75)" />
                </marker>
                <marker
                  id="arrow-win"
                  viewBox="0 0 10 10"
                  refX="14"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#34d399" />
                </marker>
                <marker
                  id="arrow-loss"
                  viewBox="0 0 10 10"
                  refX="14"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#fb7185" />
                </marker>
              </defs>

              {/* Static celestial dust */}
              <g pointerEvents="none">
                {BACKGROUND_STARS.map((star) => (
                  <circle
                    key={star.id}
                    cx={star.cx}
                    cy={star.cy}
                    r={star.r}
                    fill="#e2e8f0"
                    opacity={star.opacity}
                  />
                ))}
              </g>

              {/* Zoomable / Pannable Constellation Group */}
              <g
                transform={`translate(${CENTER + pan.x}, ${CENTER + pan.y}) scale(${zoom}) translate(${-CENTER}, ${-CENTER})`}
              >
                {/* Orbit guides */}
                <g pointerEvents="none" stroke="rgba(148,163,184,0.08)" fill="none">
                  <circle cx={CENTER} cy={CENTER} r={115} strokeDasharray="3 6" />
                  <circle cx={CENTER} cy={CENTER} r={225} strokeDasharray="3 6" />
                  <circle cx={CENTER} cy={CENTER} r={335} strokeDasharray="3 6" />
                </g>

                {/* Directed comparison edges (winner -> loser) */}
                <g>
                  {edges.map((edge) => {
                    const source = nodesById.get(edge.winnerId);
                    const target = nodesById.get(edge.loserId);
                    if (
                      !source ||
                      !target ||
                      !visibleNodeIds.has(source.id) ||
                      !visibleNodeIds.has(target.id)
                    ) {
                      return null;
                    }

                    const isWinEdge = highlightId != null && edge.winnerId === highlightId;
                    const isLossEdge = highlightId != null && edge.loserId === highlightId;
                    const isHighlighted = isWinEdge || isLossEdge;

                    const mx = (source.x + target.x) / 2;
                    const my = (source.y + target.y) / 2;
                    const dx = target.x - source.x;
                    const dy = target.y - source.y;
                    const cx = roundCoord(mx - dy * 0.08);
                    const cy = roundCoord(my + dx * 0.08);

                    const stroke = isWinEdge
                      ? "#34d399"
                      : isLossEdge
                        ? "#fb7185"
                        : "#a5b4fc";
                    const strokeOpacity = highlightId
                      ? isHighlighted
                        ? 0.92
                        : 0.06
                      : defaultEdgeOpacity;
                    const strokeWidth = isHighlighted ? 2.1 : 1.1;
                    const markerEnd = isWinEdge
                      ? "url(#arrow-win)"
                      : isLossEdge
                        ? "url(#arrow-loss)"
                        : edges.length <= 160
                          ? "url(#arrow-neutral)"
                          : undefined;

                    return (
                      <path
                        key={edge.key}
                        d={`M ${source.x} ${source.y} Q ${cx} ${cy} ${target.x} ${target.y}`}
                        fill="none"
                        stroke={stroke}
                        strokeOpacity={strokeOpacity}
                        strokeWidth={strokeWidth}
                        markerEnd={markerEnd}
                      />
                    );
                  })}
                </g>

                {/* Star Nodes */}
                <g>
                  {visibleNodes.map((node) => {
                    const isSelected = selectedId === node.id;
                    const isHovered = hoveredId === node.id;
                    const isConnected = connectedIds ? connectedIds.has(node.id) : true;
                    const isTopThree = node.rankPosition != null && node.rankPosition <= 3;

                    const fill = !node.compared
                      ? "#64748b"
                      : isTopThree
                        ? "#fbbf24"
                        : "#818cf8";
                    const ringStroke = isSelected || isHovered ? "#ffffff" : fill;
                    const nodeOpacity = connectedIds ? (isConnected ? 1 : 0.22) : 1;

                    const shouldShowLabel =
                      showLabels &&
                      (isSelected ||
                        isHovered ||
                        (connectedIds != null && isConnected && connectedIds.size <= 16) ||
                        (highlightId == null &&
                          node.compared &&
                          (visibleNodes.length <= 25 || (node.rankPosition ?? 999) <= 10)));

                    return (
                      <g
                        key={node.id}
                        data-star-node="true"
                        data-testid={`constellation-node-${node.id}`}
                        transform={`translate(${node.x}, ${node.y})`}
                        opacity={nodeOpacity}
                        className="cursor-pointer"
                        onMouseEnter={() => setHoveredId(node.id)}
                        onMouseLeave={() => setHoveredId((prev) => (prev === node.id ? null : prev))}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedId((prev) => (prev === node.id ? null : node.id));
                        }}
                      >
                        {node.compared ? (
                          <circle
                            r={node.radius + (isSelected || isHovered ? 6 : 3)}
                            fill={fill}
                            opacity={isSelected || isHovered ? 0.35 : 0.16}
                            filter="url(#star-glow)"
                          />
                        ) : null}
                        <circle
                          r={node.radius}
                          fill={fill}
                          stroke={ringStroke}
                          strokeWidth={isSelected || isHovered ? 2 : 1}
                        />
                        {shouldShowLabel ? (
                          <text
                            y={-node.radius - 6}
                            textAnchor="middle"
                            fontSize={isSelected || isHovered ? 11.5 : 10}
                            fontWeight={isSelected || isHovered || isTopThree ? 600 : 400}
                            fill={isSelected || isHovered ? "#ffffff" : "#cbd5e1"}
                            className="pointer-events-none select-none"
                          >
                            {node.rankPosition != null ? `#${node.rankPosition} ` : ""}
                            {node.anime.titleEn.length > 22
                              ? `${node.anime.titleEn.slice(0, 21)}…`
                              : node.anime.titleEn}
                          </text>
                        ) : null}
                      </g>
                    );
                  })}
                </g>
              </g>
            </svg>
          </div>
        </Card>

        {/* Inspector Sidebar */}
        <div className="space-y-4 lg:col-span-4">
          {/* Quick Star Search */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Search className="h-4 w-4 text-primary" />
                Locate Star
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search anime in this collection..."
              />
              {searchMatches.length > 0 ? (
                <div className="max-h-40 space-y-1 overflow-y-auto pt-1">
                  {searchMatches.map((node) => (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => {
                        focusNode(node.id);
                        setSearchQuery("");
                      }}
                      className="flex w-full items-center justify-between rounded-lg border border-border/60 bg-background/60 px-2.5 py-1.5 text-left text-xs hover:border-primary/50 hover:bg-secondary/50 cursor-pointer"
                    >
                      <span className="truncate font-medium text-foreground">
                        {node.anime.titleEn}
                      </span>
                      <span className="ml-2 shrink-0 text-muted-foreground">
                        {node.rankPosition != null ? `#${node.rankPosition}` : "Uncompared"}
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {flipUndoStack.length > 0 ? (
            <div
              data-testid="undo-flip-banner"
              className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-[#FFE600] px-3 py-2 font-mono text-xs font-bold text-black shadow-[3px_3px_0px_#000000]"
            >
              <span className="min-w-0 flex-1 truncate">
                {flipUndoStack[flipUndoStack.length - 1]!.label}
              </span>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => void handleUndoFlip()}
                disabled={editingHistoryIndex != null}
                data-testid="undo-flip-button"
                className="min-h-[30px] shrink-0 px-2 text-[11px]"
              >
                <Undo2 className="h-3.5 w-3.5" />
                Undo Flip ({flipUndoStack.length})
              </Button>
            </div>
          ) : null}

          {editMessage ? (
            <div className="rounded-[2px] border-2 border-black bg-[#A3E635] px-3 py-2 font-mono text-xs font-bold text-black">
              {editMessage}
            </div>
          ) : null}

          {/* Selected / Hovered Star Details + Inline Comparison Editing */}
          {activeNode ? (
            <Card className="border-primary/30" data-testid="constellation-inspector">
              <CardHeader className="pb-3">
                <div className="flex items-start gap-3">
                  <div className="relative h-24 w-16 shrink-0 overflow-hidden rounded-lg border border-border bg-secondary">
                    {activeNode.anime.posterUrl ? (
                      <Image
                        key={activeNode.anime.posterUrl}
                        src={activeNode.anime.posterUrl}
                        alt={activeNode.anime.titleEn}
                        fill
                        unoptimized
                        sizes="64px"
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <Film className="h-5 w-5 text-muted-foreground" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      {activeNode.rankPosition != null ? (
                        <Badge variant="default" className="text-xs">
                          #{activeNode.rankPosition}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs">
                          Uncompared
                        </Badge>
                      )}
                      <Badge variant="default" className="gap-1 text-xs">
                        <Star className="h-3 w-3 fill-black" />
                        MAL{" "}
                        {activeNode.anime.meanScore != null
                          ? activeNode.anime.meanScore.toFixed(2)
                          : "N/A"}
                      </Badge>
                    </div>
                    <CardTitle className="line-clamp-2 text-base">
                      {activeNode.anime.titleEn}
                    </CardTitle>
                    <CardDescription className="line-clamp-1 text-xs">
                      {getJapaneseSubtitle(activeNode.anime, japaneseTitleMode)}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 text-xs">
                <div className="flex flex-wrap gap-1.5 font-mono text-[11px] font-bold text-black">
                  <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#00F0FF] px-1.5 py-0.5">
                    <Calendar className="h-3 w-3" />
                    {formatReleasedSeason(activeNode.anime.season, activeNode.anime.seasonYear)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#F4F0EA] px-1.5 py-0.5">
                    <Tv className="h-3 w-3" />
                    {formatMediaType(activeNode.anime.mediaType)}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-1.5 py-0.5">
                    <BookOpen className="h-3 w-3" />
                    {formatSource(activeNode.anime.source)}
                  </span>
                  {formatEpisodeCount(activeNode.anime.numEpisodes) ? (
                    <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-white px-1.5 py-0.5">
                      <Layers className="h-3 w-3" />
                      {formatEpisodeCount(activeNode.anime.numEpisodes)}
                    </span>
                  ) : null}
                  {formatTotalRuntime(
                    activeNode.anime.averageEpisodeDuration,
                    activeNode.anime.numEpisodes
                  ) ? (
                    <span className="inline-flex items-center gap-1 rounded-[2px] border border-black bg-[#A3E635] px-1.5 py-0.5">
                      <Clock className="h-3 w-3" />
                      {formatTotalRuntime(
                        activeNode.anime.averageEpisodeDuration,
                        activeNode.anime.numEpisodes
                      )}
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-[2px] border-2 border-black bg-[#F4F0EA] p-2.5 text-center font-mono">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-[#3F3F46]">Record</p>
                    <p className="font-bold text-black">
                      {activeNode.wins}W – {activeNode.losses}L
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-[#3F3F46]">Win Rate</p>
                    <p className="font-bold text-black">
                      {activeNode.comparisonCount > 0
                        ? `${Math.round(activeNode.winRate * 100)}%`
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-[#3F3F46]">Strength</p>
                    <p className="font-bold text-black">
                      {activeNode.rankScore.toFixed(1)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="font-mono font-bold uppercase text-black">
                    Defeated ({activeWins.length})
                  </p>
                  {activeWins.length > 0 ? (
                    <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                      {activeWins.map((match) => {
                        const opp = nodesById.get(match.opponentId);
                        if (!opp) return null;
                        return (
                          <div
                            key={`${match.historyIndex}-${match.opponentId}`}
                            className="flex items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-[#A3E635]/35 px-2.5 py-1"
                          >
                            <button
                              type="button"
                              onClick={() => focusNode(match.opponentId)}
                              className="truncate text-left text-[11px] font-bold text-black hover:underline cursor-pointer"
                            >
                              {opp.anime.titleEn}
                            </button>
                            <button
                              type="button"
                              disabled={editingHistoryIndex === match.historyIndex}
                              onClick={() =>
                                void handleFlipComparison(match.historyIndex, match.opponentId)
                              }
                              title={`Flip result so ${opp.anime.titleEn} wins`}
                              data-testid={`flip-constellation-${match.historyIndex}`}
                              className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border-2 border-black bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-black hover:bg-[#FFE600] cursor-pointer disabled:opacity-50"
                            >
                              <ArrowLeftRight className="h-3 w-3" />
                              Flip
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="font-mono text-[#3F3F46]">No wins recorded yet.</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="font-mono font-bold uppercase text-black">
                    Lost To ({activeLosses.length})
                  </p>
                  {activeLosses.length > 0 ? (
                    <div className="max-h-36 space-y-1.5 overflow-y-auto pr-1">
                      {activeLosses.map((match) => {
                        const opp = nodesById.get(match.opponentId);
                        if (!opp) return null;
                        return (
                          <div
                            key={`${match.historyIndex}-${match.opponentId}`}
                            className="flex items-center justify-between gap-2 rounded-[2px] border-2 border-black bg-[#FF2E93]/20 px-2.5 py-1"
                          >
                            <button
                              type="button"
                              onClick={() => focusNode(match.opponentId)}
                              className="truncate text-left text-[11px] font-bold text-black hover:underline cursor-pointer"
                            >
                              {opp.anime.titleEn}
                            </button>
                            <button
                              type="button"
                              disabled={editingHistoryIndex === match.historyIndex}
                              onClick={() =>
                                void handleFlipComparison(match.historyIndex, activeNode.id)
                              }
                              title={`Flip result so ${activeNode.anime.titleEn} wins`}
                              data-testid={`flip-constellation-${match.historyIndex}`}
                              className="inline-flex shrink-0 items-center gap-1 rounded-[2px] border-2 border-black bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold text-black hover:bg-[#FFE600] cursor-pointer disabled:opacity-50"
                            >
                              <ArrowLeftRight className="h-3 w-3" />
                              Flip
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="font-mono text-[#3F3F46]">Undefeated so far.</p>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="border-dashed">
              <CardHeader>
                <CardTitle className="text-base">Select a Star</CardTitle>
                <CardDescription>
                  Click any star in the constellation to lock it in the inspector, see its wins and
                  losses, and flip any comparison directly.
                </CardDescription>
              </CardHeader>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
