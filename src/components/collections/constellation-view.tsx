"use client";

import {
  ConstellationWorkspace,
  type ConstellationCollectionOption,
} from "@/components/constellation";
import type { CollectionHistoryDetailDTO } from "@/server/collections/service";

interface ConstellationViewProps {
  collection: CollectionHistoryDetailDTO;
  collections?: readonly ConstellationCollectionOption[];
  routeMode?: "standalone" | "collection";
}

export function ConstellationView({
  collection,
  collections,
  routeMode = "collection",
}: ConstellationViewProps) {
  return (
    <ConstellationWorkspace
      initialCollection={collection}
      collections={collections}
      routeMode={routeMode}
    />
  );
}
