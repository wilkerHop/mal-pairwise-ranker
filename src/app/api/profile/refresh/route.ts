import { NextRequest, NextResponse } from "next/server";
import { isProfileCooldownBypassed } from "@/lib/profile/dev-cooldown";
import { getSessionUserId, isCurrentSessionDevPreview } from "@/server/auth";
import { refreshUserProfileSnapshotManual } from "@/server/profile/snapshot";

export async function POST(request: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const requestHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const isDevPreviewSession = await isCurrentSessionDevPreview();
  const devModeBypass = isProfileCooldownBypassed(process.env, requestHost, isDevPreviewSession);

  const result = await refreshUserProfileSnapshotManual(userId, { devModeBypass });

  if (!result.ok) {
    if (result.reason === "not_found") {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    return NextResponse.json(
      {
        error: "Profile refresh is on cooldown",
        remainingMs: result.remainingMs,
        nextAvailableAt: result.nextAvailableAt,
      },
      { status: 429 }
    );
  }

  return NextResponse.json({
    updated: result.updated,
    snapshot: result.snapshot,
  });
}
