"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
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
          <h2 className="text-2xl font-bold tracking-tight text-foreground">Your Collections</h2>
          <p className="text-sm text-muted-foreground">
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
        <Card className="border-dashed">
          <CardHeader className="items-center text-center">
            <Layers className="h-8 w-8 text-muted-foreground" />
            <CardTitle>No collections yet</CardTitle>
            <CardDescription>
              Use the filter builder above to create your first collection—for example, all anime
              rated 8 or all Madhouse titles rated 7.
            </CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <div className="grid gap-6 md:grid-cols-2" data-testid="collections-grid">
          {collections.map((collection) => (
            <Card
              key={collection.id}
              className="flex flex-col justify-between"
              data-testid={`collection-card-${collection.id}`}
            >
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <CardTitle className="text-lg">{collection.name}</CardTitle>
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
                    <Badge variant="secondary" className="shrink-0">
                      {collection.progress.percent}% sorted
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 pt-2">
                  {collection.filterBadges.map((badge) => (
                    <Badge key={badge} variant="outline" className="text-xs font-normal">
                      {badge}
                    </Badge>
                  ))}
                </div>
              </CardHeader>

              <CardContent className="space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{collection.itemCount} anime</span>
                  <span>
                    {collection.progress.completed} / {collection.progress.total} pairs
                  </span>
                </div>
                <Progress value={collection.progress.percent} />
              </CardContent>

              <CardFooter className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {!collection.progress.isCompleted ? (
                    <Button asChild size="sm">
                      <Link href={`/collections/${collection.id}/sort`}>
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
                    <Link href={`/collections/${collection.id}`}>
                      <ListOrdered className="h-4 w-4" />
                      View Rankings
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/collections/${collection.id}/constellation`}>
                      <Sparkles className="h-4 w-4" />
                      Constellation
                    </Link>
                  </Button>
                </div>

                {collection.isBasicRating ? (
                  <span
                    title="Built-in Rated N collections cannot be deleted"
                    className="inline-flex items-center gap-1 rounded-md border border-border/60 bg-secondary/40 px-2 py-1 text-[11px] text-muted-foreground"
                    data-testid={`protected-collection-${collection.id}`}
                  >
                    <Lock className="h-3 w-3" />
                    Core Tier
                  </span>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={deletingId === collection.id}
                    onClick={() => handleDelete(collection.id)}
                    aria-label={`Delete ${collection.name}`}
                  >
                    <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                  </Button>
                )}
              </CardFooter>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
