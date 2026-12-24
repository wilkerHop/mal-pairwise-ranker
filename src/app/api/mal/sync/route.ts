import { NextResponse } from "next/server";
import { MalApiError } from "@/lib/mal/client";
import { getSessionUserId, isCurrentSessionDevPreview } from "@/server/auth";
import { syncUserAnimeList } from "@/server/mal/sync";

export const maxDuration = 60;

export async function POST() {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (await isCurrentSessionDevPreview()) {
    return NextResponse.json(
      { error: "Live MAL sync is disabled in Preview Dev Mode (using pre-saved database entries)." },
      { status: 403 }
    );
  }

  try {
    const result = await syncUserAnimeList(userId);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof MalApiError) {
      return NextResponse.json(
        { error: "MyAnimeList API returned an error during sync. Please try again." },
        { status: error.status === 401 ? 401 : 502 }
      );
    }
    const message = error instanceof Error ? error.message : "Failed to sync anime list";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
