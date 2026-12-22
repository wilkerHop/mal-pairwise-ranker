import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    id: user.id,
    malUserId: user.malUserId,
    malUsername: user.malUsername,
    avatarUrl: user.avatarUrl,
    lastSyncedAt: user.lastSyncedAt ? user.lastSyncedAt.toISOString() : null,
    animeCount: user._count.animeEntries,
    collectionCount: user._count.collections,
  });
}
