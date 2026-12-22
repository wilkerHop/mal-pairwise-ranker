import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/server/auth";
import {
  CollectionNotFoundError,
  refreshCollectionMembership,
} from "@/server/collections/service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(_request: NextRequest, context: RouteContext) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  try {
    const updated = await refreshCollectionMembership(userId, id);
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof CollectionNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    throw error;
  }
}
