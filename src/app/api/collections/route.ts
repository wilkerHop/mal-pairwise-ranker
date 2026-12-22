import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/server/auth";
import {
  createCollection,
  createCollectionSchema,
  getUserFilterFacets,
  listUserCollections,
} from "@/server/collections/service";

export const maxDuration = 60;

export async function GET() {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [collections, facets] = await Promise.all([
    listUserCollections(userId),
    getUserFilterFacets(userId),
  ]);

  return NextResponse.json({ collections, facets });
}

export async function POST(request: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = createCollectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid collection payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  try {
    const collection = await createCollection(userId, parsed.data);
    return NextResponse.json(collection, { status: 201 });
  } catch (error) {
    console.error("[collections/create] Failed to create collection:", error);
    const message = error instanceof Error ? error.message : "Failed to create collection";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
