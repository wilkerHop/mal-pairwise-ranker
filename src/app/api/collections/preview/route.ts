import { NextRequest, NextResponse } from "next/server";
import { getSessionUserId } from "@/server/auth";
import { collectionFiltersSchema } from "@/server/collections/filters";
import { previewMatchingAnime } from "@/server/collections/service";

export async function POST(request: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => ({}));
  const parsed = collectionFiltersSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid filter criteria", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const preview = await previewMatchingAnime(userId, parsed.data);
  return NextResponse.json(preview);
}
