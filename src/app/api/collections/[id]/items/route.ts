import { NextResponse } from "next/server";
import {
  COLLECTION_RANKED_PAGE_BATCH_SIZE,
  COLLECTION_RANKED_TOP_COUNT,
} from "@/lib/collections/pagination";
import { getSessionUserId } from "@/server/auth";
import {
  CollectionNotFoundError,
  getCollectionFullHistory,
  getCollectionHistoryDetails,
  getCollectionRankedItemsSlice,
} from "@/server/collections/service";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get("mode");

  try {
    if (mode === "history") {
      const data = await getCollectionFullHistory(userId, id);
      return NextResponse.json(data);
    }

    if (mode === "all") {
      const full = await getCollectionHistoryDetails(userId, id);
      return NextResponse.json({ items: full.items });
    }

    const offset = Number.parseInt(
      searchParams.get("offset") ?? String(COLLECTION_RANKED_TOP_COUNT),
      10
    );
    const limit = Number.parseInt(
      searchParams.get("limit") ?? String(COLLECTION_RANKED_PAGE_BATCH_SIZE),
      10
    );

    if (!Number.isFinite(offset) || offset < 0 || !Number.isFinite(limit) || limit < 1) {
      return NextResponse.json({ error: "Invalid offset or limit query parameter." }, { status: 400 });
    }

    const slice = await getCollectionRankedItemsSlice(userId, id, offset, limit);
    return NextResponse.json(slice);
  } catch (error) {
    if (error instanceof CollectionNotFoundError) {
      return NextResponse.json({ error: "Collection not found" }, { status: 404 });
    }
    return NextResponse.json({ error: "Failed to load collection items." }, { status: 500 });
  }
}
