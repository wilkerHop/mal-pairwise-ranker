import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId, isCurrentSessionDevPreview } from "@/server/auth";
import { resolveAnimeRelationsForEntries } from "@/server/mal/relations";

const requestSchema = z.object({
  animeEntryIds: z.array(z.string().min(1)).min(1).max(12),
  forceRefresh: z.boolean().optional(),
});

export async function POST(request: Request) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Never access/decrypt stored MAL OAuth tokens during Preview Dev Mode sessions
  if (await isCurrentSessionDevPreview()) {
    return NextResponse.json({ relations: {}, fetchedCount: 0 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid animeEntryIds payload" }, { status: 400 });
  }

  try {
    const result = await resolveAnimeRelationsForEntries(
      userId,
      parsed.data.animeEntryIds,
      fetch,
      { forceRefresh: parsed.data.forceRefresh }
    );
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ relations: {}, fetchedCount: 0 });
  }
}
