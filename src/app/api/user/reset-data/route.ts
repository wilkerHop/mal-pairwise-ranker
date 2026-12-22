import { NextResponse } from "next/server";
import { getSessionUserId } from "@/server/auth";
import { clearUserSortingData } from "@/server/collections/service";

export const maxDuration = 60;

export async function POST() {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await clearUserSortingData(userId);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[user/reset-data] Failed to clear user sorting data:", error);
    const message = error instanceof Error ? error.message : "Failed to clear user data";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
