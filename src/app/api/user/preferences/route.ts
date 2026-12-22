import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUserId } from "@/server/auth";
import { updateUserContentPreferences } from "@/server/collections/service";

export const maxDuration = 60;

const updatePreferencesSchema = z.object({
  excludeHentai: z.boolean(),
});

export async function POST(request: NextRequest) {
  const userId = await getSessionUserId();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = updatePreferencesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid preferences payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const result = await updateUserContentPreferences(userId, parsed.data);
    return NextResponse.json(result);
  } catch (error) {
    console.error("[user/preferences] Failed to update preferences:", error);
    const message = error instanceof Error ? error.message : "Failed to update preferences";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
