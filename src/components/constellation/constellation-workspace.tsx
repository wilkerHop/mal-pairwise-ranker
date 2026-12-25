"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ListOrdered, Sparkles, Swords } from "lucide-react";
import { RouteTutorialController } from "@/components/tutorials/route-tutorial-controller";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FloatingUndoToast } from "@/components/ui/floating-undo-toast";
import {
  computeBoundsForNodes,
  computeConstellationLayout,
  computeNeighborhood,
} from "@/core/constellation";
import type { ComparisonRecord } from "@/core/sorting";
import { useJapaneseTitleMode } from "@/hooks/use-japanese-title-mode";
import { emitTutorialAction } from "@/hooks/use-tutorials";
import type { AnimeCardDTO, CollectionHistoryDetailDTO } from "@/server/collections/service";
import { ConstellationCanvas } from "./constellation-canvas";
import { ConstellationToolbar } from "./constellation-toolbar";
import { NodeInspector } from "./node-inspector";
import type {
  ConstellationCanvasHandle,
  ConstellationCollectionOption,
  ConstellationNodeRecord,
  ConstellationViewMode,
  OpponentMatchup,
} from "./types";

interface ConstellationWorkspaceProps {
  initialCollection: CollectionHistoryDetailDTO;
  collections?: readonly ConstellationCollectionOption[];
  routeMode?: "standalone" | "collection";
}

interface FlipUndoEntry {
  readonly flipToken: number;
  readonly historyIndex: number;
  readonly previousWinnerId: string;
  readonly label: string;
}

export function ConstellationWorkspace({
  initialCollection,
  collections = [],
  routeMode = "collection",
}: ConstellationWorkspaceProps) {
  const [collection, setCollection] = useState<CollectionHistoryDetailDTO>(initialCollection);
  const [history, setHistory] = useState<ComparisonRecord[]>(initialCollection.history);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ConstellationViewMode>("full");
  const [showUncompared, setShowUncompared] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [switchingCollection, setSwitchingCollection] = useState(false);
  const [flipUndoStack, setFlipUndoStack] = useState<FlipUndoEntry[]>([]);
  const [editMessage, setEditMessage] = useState<string | null>(null);

  const canvasHandleRef = useRef<ConstellationCanvasHandle | null>(null);
  const activeCollectionIdRef = useRef<string>(initialCollection.id);
  const flipSeqRef = useRef(0);
  const latestFlipTokenRef = useRef<Map<string, number>>(new Map());
  const pendingFocusFitIdRef = useRef<string | null>(null);
  const { mode: japaneseTitleMode, toggleMode: toggleJapaneseTitleMode } = useJapaneseTitleMode();

  useEffect(() => {
    activeCollectionIdRef.current = collection.id;
  }, [collection.id]);

  const itemIds = useMemo(
    () => collection.items.map((item) => item.animeEntryId),
    [collection.items]
  );

  const animeById = useMemo(
    () => new Map<string, AnimeCardDTO>(collection.items.map((item) => [item.animeEntryId, item.anime])),
    [collection.items]
  );

  const layout = useMemo(
    () => computeConstellationLayout(itemIds, history),
    [itemIds, history]
  );

  const { winsByNode, lossesByNode } = useMemo(() => {
    const winsMap = new Map<string, OpponentMatchup[]>();
    const lossesMap = new Map<string, OpponentMatchup[]>();

    for (const edge of layout.edges) {
      const winEntry: OpponentMatchup = {
        historyIndex: edge.historyIndex,
        opponentId: edge.loserId,
        timestamp: edge.timestamp,
      };
      const wList = winsMap.get(edge.winnerId);
      if (wList) wList.push(winEntry);
      else winsMap.set(edge.winnerId, [winEntry]);

      const lossEntry: OpponentMatchup = {
        historyIndex: edge.historyIndex,
        opponentId: edge.winnerId,
        timestamp: edge.timestamp,
      };
      const lList = lossesMap.get(edge.loserId);
      if (lList) lList.push(lossEntry);
      else lossesMap.set(edge.loserId, [lossEntry]);
    }

    return { winsByNode: winsMap, lossesByNode: lossesMap };
  }, [layout.edges]);

  const allNodeRecords = useMemo<ConstellationNodeRecord[]>(() => {
    const list: ConstellationNodeRecord[] = [];
    for (const node of layout.nodes) {
      const anime = animeById.get(node.id);
      if (anime) {
        list.push({ layout: node, anime });
      }
    }
    return list;
  }, [animeById, layout.nodes]);

  const nodeRecordsById = useMemo(
    () => new Map<string, ConstellationNodeRecord>(allNodeRecords.map((r) => [r.layout.id, r])),
    [allNodeRecords]
  );

  const visibleLayoutNodes = useMemo(
    () => (showUncompared ? layout.nodes : layout.nodes.filter((n) => n.compared)),
    [layout.nodes, showUncompared]
  );

  const visibleBounds = useMemo(
    () => (showUncompared ? layout.bounds : computeBoundsForNodes(visibleLayoutNodes)),
    [layout.bounds, showUncompared, visibleLayoutNodes]
  );

  const visibleNodeIdSet = useMemo(
    () => new Set(visibleLayoutNodes.map((n) => n.id)),
    [visibleLayoutNodes]
  );

  const visibleEdges = useMemo(
    () =>
      layout.edges.filter(
        (e) => visibleNodeIdSet.has(e.winnerId) && visibleNodeIdSet.has(e.loserId)
      ),
    [layout.edges, visibleNodeIdSet]
  );

  const highlightId = viewMode === "focus" ? selectedId : (hoveredId ?? selectedId);

  const connectedIds = useMemo(() => {
    if (!highlightId) return null;
    return computeNeighborhood(highlightId, visibleEdges).connectedNodeIds;
  }, [highlightId, visibleEdges]);

  const activeNodeRecord = selectedId ? nodeRecordsById.get(selectedId) ?? null : null;
  const activeWins = activeNodeRecord ? (winsByNode.get(activeNodeRecord.layout.id) ?? []) : [];
  const activeLosses = activeNodeRecord ? (lossesByNode.get(activeNodeRecord.layout.id) ?? []) : [];

  const topNodes = useMemo(() => allNodeRecords.slice(0, 8), [allNodeRecords]);

  // Keyboard shortcuts for fast desktop exploration (+, -, 0 to fit, Escape to clear)
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "Escape" && selectedId !== null) {
        setSelectedId(null);
        setViewMode("full");
      } else if (event.key === "+" || event.key === "=") {
        canvasHandleRef.current?.zoomBy(1.25);
        emitTutorialAction("constellation:navigate");
      } else if (event.key === "-") {
        canvasHandleRef.current?.zoomBy(0.8);
        emitTutorialAction("constellation:navigate");
      } else if (event.key === "0") {
        canvasHandleRef.current?.fitAll();
        emitTutorialAction("constellation:navigate");
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedId]);

  const handleCameraInteract = useCallback(() => {
    emitTutorialAction("constellation:navigate");
  }, []);

  const handleSelectNode = useCallback(
    (nodeId: string | null) => {
      setSelectedId(nodeId);
      if (nodeId) {
        const record = nodeRecordsById.get(nodeId);
        if (record && !record.layout.compared && !showUncompared) {
          setShowUncompared(true);
        }
        emitTutorialAction("constellation:select-node");
      } else {
        setViewMode("full");
      }
    },
    [nodeRecordsById, showUncompared]
  );

  const handleJumpToNode = useCallback(
    (nodeId: string) => {
      const record = nodeRecordsById.get(nodeId);
      if (!record) return;
      if (!record.layout.compared && !showUncompared) {
        setShowUncompared(true);
      }
      setSelectedId(nodeId);
      emitTutorialAction("constellation:navigate");
      emitTutorialAction("constellation:select-node");
      canvasHandleRef.current?.focusNode(nodeId, 1.3);
    },
    [nodeRecordsById, showUncompared]
  );

  useEffect(() => {
    const pendingId = pendingFocusFitIdRef.current;
    if (!pendingId || viewMode !== "focus" || selectedId !== pendingId) {
      return;
    }
    if (!visibleNodeIdSet.has(pendingId)) return;
    pendingFocusFitIdRef.current = null;
    const hood = computeNeighborhood(pendingId, visibleEdges);
    canvasHandleRef.current?.fitNodes(hood.connectedNodeIds);
  }, [selectedId, viewMode, visibleEdges, visibleNodeIdSet]);

  const handleChangeViewMode = useCallback(
    (nextMode: ConstellationViewMode) => {
      if (nextMode === "focus") {
        const targetId = selectedId ?? topNodes[0]?.layout.id ?? null;
        if (!targetId) {
          pendingFocusFitIdRef.current = null;
          setViewMode("full");
          return;
        }
        const record = nodeRecordsById.get(targetId);
        const needsReveal = Boolean(record && !record.layout.compared && !showUncompared);
        if (needsReveal) {
          setShowUncompared(true);
          pendingFocusFitIdRef.current = targetId;
        } else {
          pendingFocusFitIdRef.current = null;
        }
        setSelectedId(targetId);
        setViewMode("focus");
        if (!needsReveal) {
          const hood = computeNeighborhood(targetId, visibleEdges);
          canvasHandleRef.current?.fitNodes(hood.connectedNodeIds);
        }
        emitTutorialAction("constellation:manage-view");
        return;
      }
      pendingFocusFitIdRef.current = null;
      setViewMode("full");
      canvasHandleRef.current?.fitAll();
      emitTutorialAction("constellation:manage-view");
    },
    [nodeRecordsById, selectedId, showUncompared, topNodes, visibleEdges]
  );

  const handleFlipComparison = useCallback(
    (historyIndex: number, newWinnerId: string, recordForUndo = true) => {
      const existing = history[historyIndex];
      if (!existing || existing.winnerId === newWinnerId) {
        return;
      }

      const previousWinnerId = existing.winnerId;
      const requestCollectionId = collection.id;
      const flipKey = `${requestCollectionId}:${historyIndex}`;
      const flipToken = (flipSeqRef.current += 1);
      latestFlipTokenRef.current.set(flipKey, flipToken);
      setEditMessage(null);

      // 100% Optimistic update (0ms wait!)
      setHistory((current) =>
        current.map((rec, idx) =>
          idx === historyIndex
            ? {
                ...rec,
                winnerId: newWinnerId,
                loserId: newWinnerId === rec.leftId ? rec.rightId : rec.leftId,
              }
            : rec
        )
      );
      emitTutorialAction("constellation:manage-view");

      if (recordForUndo) {
        const winnerTitle = animeById.get(newWinnerId)?.titleEn ?? "star";
        setFlipUndoStack((prev) => [
          ...prev,
          {
            flipToken,
            historyIndex,
            previousWinnerId,
            label: `Flipped #${historyIndex + 1} → ${winnerTitle}`,
          },
        ]);
      }

      void fetch(`/api/collections/${requestCollectionId}/compare`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operations: [{ type: "edit", historyIndex, winnerAnimeEntryId: newWinnerId }],
        }),
        keepalive: true,
      })
        .then((res) => {
          if (!res.ok) {
            throw new Error("Save failed");
          }
        })
        .catch(() => {
          if (activeCollectionIdRef.current !== requestCollectionId) {
            return;
          }
          setFlipUndoStack((prev) => prev.filter((entry) => entry.flipToken !== flipToken));
          if (latestFlipTokenRef.current.get(flipKey) !== flipToken) {
            return;
          }
          setHistory((current) => {
            const rec = current[historyIndex];
            if (!rec || rec.winnerId !== newWinnerId) {
              return current;
            }
            return current.map((item, idx) =>
              idx === historyIndex
                ? {
                    ...item,
                    winnerId: previousWinnerId,
                    loserId: previousWinnerId === item.leftId ? item.rightId : item.leftId,
                  }
                : item
            );
          });
          setEditMessage("Failed to save flipped comparison — change was rolled back.");
        });
    },
    [animeById, collection.id, history]
  );

  const handleUndoFlip = useCallback(() => {
    if (flipUndoStack.length === 0) return;
    const last = flipUndoStack[flipUndoStack.length - 1]!;
    setFlipUndoStack((prev) => prev.slice(0, -1));
    handleFlipComparison(last.historyIndex, last.previousWinnerId, false);
  }, [flipUndoStack, handleFlipComparison]);

  const handleSelectCollection = useCallback(
    async (nextCollectionId: string) => {
      if (!nextCollectionId || nextCollectionId === collection.id || switchingCollection) {
        return;
      }
      setSwitchingCollection(true);
      setEditMessage(null);
      try {
        const res = await fetch(`/api/collections/${nextCollectionId}/constellation`);
        if (!res.ok) {
          setEditMessage("Could not load that collection's constellation graph.");
          return;
        }
        const nextData = (await res.json()) as CollectionHistoryDetailDTO;
        activeCollectionIdRef.current = nextData.id;
        latestFlipTokenRef.current.clear();
        pendingFocusFitIdRef.current = null;
        setCollection(nextData);
        setHistory(nextData.history);
        setSelectedId(null);
        setHoveredId(null);
        setViewMode("full");
        setFlipUndoStack([]);

        if (typeof window !== "undefined") {
          const nextUrl =
            routeMode === "standalone"
              ? `/constellation?collection=${encodeURIComponent(nextData.id)}`
              : `/collections/${encodeURIComponent(nextData.id)}/constellation`;
          window.history.replaceState(window.history.state, "", nextUrl);
        }
      } catch {
        setEditMessage("Network error while switching collections.");
      } finally {
        setSwitchingCollection(false);
      }
    },
    [collection.id, routeMode, switchingCollection]
  );

  const collectionOptions: readonly ConstellationCollectionOption[] = useMemo(() => {
    if (collections.length > 0) {
      return collections;
    }
    return [
      {
        id: collection.id,
        name: collection.name,
        itemCount: collection.items.length,
        completedPairs: collection.progress.completed,
        totalPairs: collection.progress.total,
        isBasicRating: collection.isBasicRating,
      },
    ];
  }, [collection, collections]);

  return (
    <div className="min-w-0 max-w-full space-y-4 sm:space-y-5">
      {/* Guided Interactive Constellation Tutorial Controller */}
      <RouteTutorialController route="constellation" />

      {/* Compact Neo-Brutalist Header */}
      <header className="min-w-0 max-w-full overflow-hidden rounded-[2px] border-[3px] border-black bg-white p-3.5 shadow-[4px_4px_0px_#000000] sm:p-5 sm:shadow-[6px_6px_0px_#000000]">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-bold uppercase text-[#3F3F46]">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1 hover:text-black hover:underline"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Lists
              </Link>
              <span>/</span>
              <Link
                href={`/collections/${collection.id}`}
                className="max-w-[160px] truncate hover:text-black hover:underline"
              >
                {collection.name}
              </Link>
              <span>/</span>
              <span className="text-black">Constellation</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="flex min-w-0 items-center gap-2 break-words font-display text-xl uppercase tracking-tight text-black sm:text-2xl lg:text-3xl">
                <Sparkles className="h-5 w-5 shrink-0 sm:h-6 sm:w-6" />
                <span className="break-words">{collection.name} Constellation</span>
              </h1>
              <Badge variant="default">
                {layout.edges.length} edge{layout.edges.length === 1 ? "" : "s"}
              </Badge>
              <Badge variant="secondary">
                {layout.comparedCount} / {layout.nodes.length} charted
              </Badge>
            </div>
            <p className="text-xs font-medium text-[#3F3F46] sm:text-sm">
              Native neighbor-clustered map: defeated anime orbit closer to the winners that beat
              them. Tap any star to inspect or flip matchups live.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!collection.progress.isCompleted ? (
              <Button asChild size="sm">
                <Link href={`/collections/${collection.id}/sort`}>
                  <Swords className="h-4 w-4" />
                  {collection.progress.completed > 0 ? "Resume Sort" : "Start Sort"}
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
        </div>
      </header>

      {/* Toolbar: Collection Selector + Search Combobox + View Modes + Legend */}
      <ConstellationToolbar
        collections={collectionOptions}
        activeCollectionId={collection.id}
        switchingCollection={switchingCollection}
        onSelectCollection={(nextId) => void handleSelectCollection(nextId)}
        nodeRecords={allNodeRecords}
        onJumpToNode={handleJumpToNode}
        onSearchInteract={handleCameraInteract}
        viewMode={viewMode}
        canFocus={selectedId !== null || topNodes.length > 0}
        onChangeViewMode={handleChangeViewMode}
        showUncompared={showUncompared}
        onToggleUncompared={() => setShowUncompared((prev) => !prev)}
        showLabels={showLabels}
        onToggleLabels={() => setShowLabels((prev) => !prev)}
        japaneseTitleMode={japaneseTitleMode}
        onToggleJapaneseTitleMode={toggleJapaneseTitleMode}
      />

      {/* Main Workspace Grid: HiDPI Canvas + Responsive Inspector */}
      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-12 lg:gap-5">
        <div className="min-w-0 lg:col-span-8">
          <ConstellationCanvas
            ref={canvasHandleRef}
            collectionId={collection.id}
            nodes={visibleLayoutNodes}
            edges={visibleEdges}
            animeById={animeById}
            bounds={visibleBounds}
            orbitRadius={layout.orbitRadius}
            selectedId={selectedId}
            hoveredId={hoveredId}
            connectedIds={connectedIds}
            viewMode={viewMode}
            showLabels={showLabels}
            onSelectNode={handleSelectNode}
            onHoverNode={setHoveredId}
            onCameraInteract={handleCameraInteract}
            onExitFocusMode={() => handleChangeViewMode("full")}
          />
        </div>

        <NodeInspector
          activeNode={activeNodeRecord}
          nodeRecordsById={nodeRecordsById}
          topNodes={topNodes}
          wins={activeWins}
          losses={activeLosses}
          viewMode={viewMode}
          japaneseTitleMode={japaneseTitleMode}
          editMessage={editMessage}
          onSelectNode={handleJumpToNode}
          onCloseInspector={() => {
            setSelectedId(null);
            setViewMode("full");
          }}
          onToggleFocusMode={() =>
            handleChangeViewMode(viewMode === "focus" ? "full" : "focus")
          }
          onFlipComparison={(historyIndex, newWinnerId) =>
            handleFlipComparison(historyIndex, newWinnerId, true)
          }
        />
      </div>

      {/* Always-Visible Floating Undo Flip Toast */}
      <FloatingUndoToast
        count={flipUndoStack.length}
        label={flipUndoStack.length > 0 ? flipUndoStack[flipUndoStack.length - 1]!.label : null}
        onUndo={handleUndoFlip}
        onDismiss={() => setFlipUndoStack([])}
      />
    </div>
  );
}
