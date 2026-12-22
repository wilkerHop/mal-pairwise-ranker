import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/server/auth";
import {
  CollectionNotFoundError,
  recordCollectionComparison,
} from "@/server/collections/service";

const compareBodySchema = z.object({
  winnerAnimeEntryId: z.string().min(1),
});

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, context: RouteContext) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = compareBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "winnerAnimeEntryId is required" }, { status: 400 });
  }

  const { id } = await context.params;
  try {
    const updated = await recordCollectionComparison(userId, id, parsed.data.winnerAnimeEntryId);
    return NextResponse.json(updated);
  } catch (error) {
    if (error instanceof CollectionNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof Error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
