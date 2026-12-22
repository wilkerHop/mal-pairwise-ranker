import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/server/auth";
import {
  applyCollectionOperations,
  CollectionNotFoundError,
  recordCollectionComparison,
} from "@/server/collections/service";

const sortingOperationSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("pick"),
    winnerAnimeEntryId: z.string().min(1),
    timestamp: z.number().finite().optional(),
  }),
  z.object({
    type: z.literal("undo"),
  }),
  z.object({
    type: z.literal("skip"),
  }),
  z.object({
    type: z.literal("edit"),
    historyIndex: z.number().int().nonnegative(),
    winnerAnimeEntryId: z.string().min(1),
    timestamp: z.number().finite().optional(),
  }),
]);

const compareBodySchema = z.union([
  z.object({
    operations: z.array(sortingOperationSchema).min(1).max(500),
  }),
  z.object({
    winnerAnimeEntryId: z.string().min(1),
  }),
]);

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
    return NextResponse.json(
      { error: "Provide winnerAnimeEntryId or a non-empty operations array" },
      { status: 400 }
    );
  }

  const { id } = await context.params;
  try {
    if ("operations" in parsed.data) {
      const receipt = await applyCollectionOperations(userId, id, parsed.data.operations);
      return NextResponse.json(receipt);
    }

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
