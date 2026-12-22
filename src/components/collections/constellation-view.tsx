"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Eye,
  EyeOff,
  Film,
  ListOrdered,
  RotateCcw,
  Search,
  Sparkles,
  Star,
  Swords,
  Tag,
  Tv,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  formatMediaType,
  formatReleasedSeason,
  formatSource,
} from "@/components/sorting/anime-comparison-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { computeRankings, deserializeSessionState } from "@/core/sorting";
import type { AnimeCardDTO, CollectionDetailDTO } from "@/server/collections/service";

interface ConstellationViewProps {
  collection: CollectionDetailDTO;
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
  winnerId: string;
  loserId: string;
  timestamp: number;
}

const VIEWBOX_SIZE = 920;
const CENTER = VIEWBOX_SIZE / 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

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
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [showUncompared, setShowUncompared] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragOrigin, setDragOrigin] = useState<{
    pointerX: number;
    pointerY: number;
    panX: number;
    panY: number;
  } | null>(null);

  const { nodes, edges, nodesById, winsByNode, lossesByNode, comparedCount } = useMemo(() => {
    const session = deserializeSessionState(collection.compactSession);
    const rankings = computeRankings(session.itemIds, session.history);
    const rankMap = new Map(rankings.map((r) => [r.itemId, r]));
    const animeMap = new Map<string, AnimeCardDTO>(
      collection.items.map((item) => [item.animeEntryId, item.anime])
    );

    const directedEdges: DirectedEdge[] = session.history.map((record, idx) => ({
      key: `${record.winnerId}->${record.loserId}-${idx}`,
      winnerId: record.winnerId,
      loserId: record.loserId,
      timestamp: record.timestamp,
    }));

    const winsMap = new Map<string, string[]>();
    const lossesMap = new Map<string, string[]>();
    for (const edge of directedEdges) {
      const wList = winsMap.get(edge.winnerId);
      if (wList) wList.push(edge.loserId);
      else winsMap.set(edge.winnerId, [edge.loserId]);

      const lList = lossesMap.get(edge.loserId);
      if (lList) lList.push(edge.winnerId);
      else lossesMap.set(edge.loserId, [edge.winnerId]);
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

    for (const item of comparedItems) {
      const stats = rankMap.get(item.id)!;
      const normalized = comparedItems.length === 1 ? 0 : item.rankIdx / (maxCompared - 1);
      // Top ranked stars orbit near the luminous core; lower ranks expand outward
      const ringRadius = comparedItems.length === 1 ? 0 : 42 + Math.sqrt(normalized) * 290;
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

    const uncomparedTotal = Math.max(1, uncomparedItems.length);
    for (let i = 0; i < uncomparedItems.length; i += 1) {
      const item = uncomparedItems[i]!;
      const ringLayer = i % 2;
      const ringRadius = 365 + ringLayer * 34;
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

    // Light repulsion pass on compared stars to guarantee crisp visual spacing
    const comparedSlice = starNodes.filter((n) => n.compared);
    for (let iter = 0; iter < 8; iter += 1) {
      for (let i = 0; i < comparedSlice.length; i += 1) {
        const a = comparedSlice[i]!;
        for (let j = i + 1; j < comparedSlice.length; j += 1) {
          const b = comparedSlice[j]!;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 0.001;
          const minDist = a.radius + b.radius + 16;
          if (dist < minDist) {
            const push = (minDist - dist) * 0.35;
            const ux = dx / dist;
            const uy = dy / dist;
            a.x -= ux * push;
            a.y -= uy * push;
            b.x += ux * push;
            b.y += uy * push;
          }
        }
      }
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
  }, [collection.compactSession, collection.items]);

  const activeId = hoveredId ?? selectedId;
  const activeNode = activeId ? nodesById.get(activeId) ?? null : null;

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
    if (!activeId) {
      return null;
    }
    const set = new Set<string>([activeId]);
    for (const id of winsByNode.get(activeId) ?? []) {
      set.add(id);
    }
    for (const id of lossesByNode.get(activeId) ?? []) {
      set.add(id);
    }
    return set;
  }, [activeId, lossesByNode, winsByNode]);

  const defaultEdgeOpacity = edges.length > 300 ? 0.14 : edges.length > 100 ? 0.24 : 0.4;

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
      x: (CENTER - target.x) * zoom,
      y: (CENTER - target.y) * zoom,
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
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border/70 pb-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1 hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Dashboard
            </Link>
            <span>/</span>
            <Link
              href={`/collections/${collection.id}`}
              className="hover:text-foreground transition-colors"
            >
              {collection.name}
            </Link>
            <span>/</span>
            <span className="text-foreground">Constellation</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              <Sparkles className="h-6 w-6 text-primary" />
              {collection.name} Constellation
            </h1>
            <Badge variant="secondary">
              {edges.length} comparison{edges.length === 1 ? "" : "s"} mapped
            </Badge>
            <Badge variant="outline">
              {comparedCount} / {nodes.length} stars charted
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Every directed star-line represents a head-to-head matchup (winner → defeated). Click or
            hover any star to inspect its dominance web.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
        {/* Star Map */}
        <Card className="overflow-hidden border-primary/25 bg-[#060918] lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-black/30 px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-3 text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_#fbbf24]" />
                Top 3
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-indigo-400 shadow-[0_0_8px_#818cf8]" />
                Charted
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-slate-500" />
                Uncompared
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-300">
                <span className="h-0.5 w-4 bg-emerald-400" />
                Beat
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-300">
                <span className="h-0.5 w-4 bg-rose-400" />
                Lost to
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-slate-300"
                onClick={() => setShowUncompared((prev) => !prev)}
              >
                {showUncompared ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                Uncompared
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-slate-300"
                onClick={() => setShowLabels((prev) => !prev)}
              >
                <Tag className="h-3.5 w-3.5" />
                Labels
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-slate-300"
                onClick={() => setZoom((z) => Math.min(4, Number((z * 1.25).toFixed(2))))}
                aria-label="Zoom in"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-slate-300"
                onClick={() => setZoom((z) => Math.max(0.5, Number((z * 0.8).toFixed(2))))}
                aria-label="Zoom out"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-slate-300"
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
                  No pairwise comparisons recorded yet — complete matchups to illuminate constellation lines.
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

                    const isWinEdge = activeId != null && edge.winnerId === activeId;
                    const isLossEdge = activeId != null && edge.loserId === activeId;
                    const isHighlighted = isWinEdge || isLossEdge;

                    // Subtle curve so dense constellations read organically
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
                    const strokeOpacity = activeId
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
                        (activeId == null &&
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

          {/* Selected / Hovered Star Details */}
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
                      <Badge variant="secondary" className="gap-1 text-xs text-amber-300">
                        <Star className="h-3 w-3 fill-amber-300" />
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
                      {activeNode.anime.titleJa}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4 text-xs">
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5 text-primary" />
                    {formatReleasedSeason(activeNode.anime.season, activeNode.anime.seasonYear)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Tv className="h-3.5 w-3.5 text-primary" />
                    {formatMediaType(activeNode.anime.mediaType)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="h-3.5 w-3.5 text-primary" />
                    {formatSource(activeNode.anime.source)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-xl border border-border/70 bg-background/50 p-2.5 text-center">
                  <div>
                    <p className="text-[11px] text-muted-foreground">Record</p>
                    <p className="font-semibold text-foreground">
                      {activeNode.wins}W – {activeNode.losses}L
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Win Rate</p>
                    <p className="font-semibold text-foreground">
                      {activeNode.comparisonCount > 0
                        ? `${Math.round(activeNode.winRate * 100)}%`
                        : "—"}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-muted-foreground">Score</p>
                    <p className="font-mono font-semibold text-primary">
                      {activeNode.rankScore.toFixed(1)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="font-semibold text-emerald-300">
                    Defeated ({activeWins.length})
                  </p>
                  {activeWins.length > 0 ? (
                    <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                      {activeWins.map((oppId, idx) => {
                        const opp = nodesById.get(oppId);
                        if (!opp) return null;
                        return (
                          <button
                            key={`${oppId}-${idx}`}
                            type="button"
                            onClick={() => focusNode(oppId)}
                            className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] text-emerald-200 hover:bg-emerald-500/20 cursor-pointer"
                          >
                            {opp.anime.titleEn}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">No wins recorded yet.</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <p className="font-semibold text-rose-300">Lost To ({activeLosses.length})</p>
                  {activeLosses.length > 0 ? (
                    <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                      {activeLosses.map((oppId, idx) => {
                        const opp = nodesById.get(oppId);
                        if (!opp) return null;
                        return (
                          <button
                            key={`${oppId}-${idx}`}
                            type="button"
                            onClick={() => focusNode(oppId)}
                            className="rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-[11px] text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                          >
                            {opp.anime.titleEn}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-muted-foreground">Undefeated so far.</p>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : (
            <Card className="border-dashed">
              <CardHeader>
                <CardTitle className="text-base">Select a Star</CardTitle>
                <CardDescription>
                  Click or hover any star in the constellation to inspect its MAL details, current
                  rank, and every head-to-head win and loss recorded so far.
                </CardDescription>
              </CardHeader>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
