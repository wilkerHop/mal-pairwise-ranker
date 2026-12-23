"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Film,
  Layers,
  ListOrdered,
  Lock,
  Plus,
  Sparkles,
  Swords,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type {
  CollectionDetailDTO,
  CollectionSummaryDTO,
  UserFilterFacets,
} from "@/server/collections/service";
import { CollectionBuilder } from "./collection-builder";

interface CollectionsWorkspaceProps {
  initialCollections: CollectionSummaryDTO[];
  facets: UserFilterFacets;
}

function getFilterBadgeVariant(
  badge: string
): "default" | "secondary" | "magenta" | "success" | "outline" {
  const lower = badge.toLowerCase();
  if (lower.startsWith("score:")) return "default";
  if (lower.startsWith("studio:")) return "secondary";
  if (lower.startsWith("genre:")) return "magenta";
  if (lower.startsWith("season:") || lower.startsWith("years:")) return "success";
  return "outline";
}

export function CollectionsWorkspace({ initialCollections, facets }: CollectionsWorkspaceProps) {
  const router = useRouter();
  const [collections, setCollections] = useState<CollectionSummaryDTO[]>(initialCollections);
  const [showBuilder, setShowBuilder] = useState(initialCollections.length === 0);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function handleCreated(created: CollectionDetailDTO) {
    const summary: CollectionSummaryDTO = {
      id: created.id,
      name: created.name,
      description: created.description,
      filters: created.filters,
      filterBadges: created.filterBadges,
      isBasicRating: created.isBasicRating,
      itemCount: created.items.length,
      topPosters: created.items.slice(0, 3).map((item) => ({
        id: item.anime.id,
        titleEn: item.anime.titleEn,
        posterUrl: item.anime.posterUrl,
      })),
      progress: created.progress,
      updatedAt: new Date().toISOString(),
    };
    setCollections((prev) => [summary, ...prev]);
    setShowBuilder(false);
    router.refresh();
  }

  async function handleDelete(collectionId: string) {
    setDeletingId(collectionId);
    try {
      const res = await fetch(`/api/collections/${collectionId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setCollections((prev) => prev.filter((c) => c.id !== collectionId));
        router.refresh();
      }
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl uppercase tracking-tight text-black sm:text-3xl">
            Your Collections
          </h2>
          <p className="text-sm font-medium text-[#3F3F46]">
            Create unlimited filtered slices of your list. Rankings stay isolated inside each
            collection.
          </p>
        </div>
        {!showBuilder ? (
          <Button onClick={() => setShowBuilder(true)}>
            <Plus className="h-4 w-4" />
            New Collection
          </Button>
        ) : null}
      </div>

      {showBuilder ? (
        <CollectionBuilder
          facets={facets}
          onCreated={handleCreated}
          onCancel={collections.length > 0 ? () => setShowBuilder(false) : undefined}
        />
      ) : null}

      {collections.length === 0 ? (
        <Card>
          <CardHeader className="items-center text-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-[2px] border-2 border-black bg-[#FFE600] shadow-[3px_3px_0px_#000000]">
              <Layers className="h-6 w-6 text-black" />
            </div>
            <CardTitle>No collections yet</CardTitle>
            <CardDescription>
              Use the filter builder above to create your first collection—for example, all anime
              rated 8 or all Madhouse titles rated 7.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div
          className="grid gap-6 md:grid-cols-2 lg:grid-cols-12"
          data-testid="collections-grid"
        >
          {collections.map((collection, idx) => {
            // Bento-style span: feature top 2 collections wider on desktop when >= 3 exist
            const bentoSpan =
              collections.length >= 3 && idx < 2 ? "lg:col-span-6" : "lg:col-span-6";

            return (
              <Card
                key={collection.id}
                className={`flex flex-col justify-between transition-transform duration-100 hover:-translate-x-[2px] hover:-translate-y-[2px] hover:shadow-[8px_8px_0px_#000000] ${bentoSpan}`}
                data-testid={`collection-card-${collection.id}`}
              >
                <CardHeader className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <CardTitle className="truncate text-xl">{collection.name}</CardTitle>
                      {collection.description ? (
                        <CardDescription>{collection.description}</CardDescription>
                      ) : null}
                    </div>
                    {collection.progress.isCompleted ? (
                      <Badge variant="success" className="shrink-0 gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Ranked
                      </Badge>
                    ) : (
                      <Badge variant="default" className="shrink-0">
                        {collection.progress.percent}% sorted
                      </Badge>
                    )}
                  </div>

                  {/* Colored Neo-Brutalist Filter Pills */}
                  <div className="flex flex-wrap gap-1.5">
                    {collection.filterBadges.map((badge) => (
                      <Badge key={badge} variant={getFilterBadgeVariant(badge)}>
                        {badge}
                      </Badge>
                    ))}
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Mini Collage of Top 3 Ranked Posters */}
                  {collection.topPosters.length > 0 ? (
                    <div className="grid grid-cols-3 gap-2.5 rounded-[2px] border-2 border-black bg-[#F4F0EA] p-2.5 zine-halftone">
                      {collection.topPosters.map((poster, posterIdx) => (
                        <div
                          key={poster.id}
                          className="relative aspect-[2/3] overflow-hidden rounded-[2px] border-2 border-black bg-white shadow-[2px_2px_0px_#000000]"
                        >
                          <span
                            className={`absolute left-1 top-1 z-10 rounded-[1px] border border-black px-1 py-0.5 font-display text-[10px] leading-none ${
                              posterIdx === 0
                                ? "bg-[#FFE600] text-black"
                                : posterIdx === 1
                                  ? "bg-[#00F0FF] text-black"
                                  : "bg-[#FF2E93] text-white"
                            }`}
                          >
                            #{String(posterIdx + 1).padStart(2, "0")}
                          </span>
                          {poster.posterUrl ? (
                            <Image
                              src={poster.posterUrl}
                              alt={poster.titleEn}
                              fill
                              unoptimized
                              sizes="120px"
                              className="object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full flex-col items-center justify-center gap-1 p-1.5 text-center">
                              <Film className="h-4 w-4 text-black" />
                              <span className="line-clamp-2 font-mono text-[9px] font-bold leading-tight text-black">
                                {poster.titleEn}
                              </span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {/* Chunky Progress Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between font-mono text-xs font-bold uppercase text-black">
                      <span>{collection.itemCount} anime</span>
                      <span>
                        {collection.progress.completed} / {collection.progress.total} pairs
                      </span>
                    </div>
                    <Progress
                      value={collection.progress.percent}
                      indicatorClassName={
                        collection.progress.isCompleted ? "bg-[#A3E635]" : "bg-[#FFE600]"
                      }
                    />
                  </div>
                </CardContent>

                <CardFooter className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-black pt-4">
                  <div className="flex flex-wrap items-center gap-2">
                    {!collection.progress.isCompleted ? (
                      <Button asChild size="sm">
                        <Link href={`/collections/${collection.id}/sort`} prefetch={false}>
                          <Swords className="h-4 w-4" />
                          {collection.progress.completed > 0 ? "Resume Sorting" : "Start Sorting"}
                        </Link>
                      </Button>
                    ) : null}
                    <Button
                      asChild
                      size="sm"
                      variant={collection.progress.isCompleted ? "default" : "secondary"}
                    >
                      <Link href={`/collections/${collection.id}`} prefetch={false}>
                        <ListOrdered className="h-4 w-4" />
                        View Rankings
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/collections/${collection.id}/constellation`} prefetch={false}>
                        <Sparkles className="h-4 w-4" />
                        Constellation
                      </Link>
                    </Button>
                  </div>

                  {collection.isBasicRating ? (
                    <span
                      title="Built-in Rated N collections cannot be deleted"
                      className="inline-flex items-center gap-1 rounded-[2px] border-2 border-black bg-[#F4F0EA] px-2 py-1 font-mono text-[10px] font-bold uppercase text-black"
                      data-testid={`protected-collection-${collection.id}`}
                    >
                      <Lock className="h-3 w-3" />
                      Core Tier
                    </span>
                  ) : (
                    <Button
                      variant="destructive"
                      size="icon"
                      disabled={deletingId === collection.id}
                      onClick={() => handleDelete(collection.id)}
                      aria-label={`Delete ${collection.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
