import { z } from "zod";
import type { SortingSessionState } from "./types";

const pairMatchupSchema = z
  .object({
    leftId: z.string().min(1),
    rightId: z.string().min(1),
  })
  .refine((pair) => pair.leftId !== pair.rightId, {
    message: "Pair items must be distinct",
  });

const comparisonRecordSchema = z
  .object({
    leftId: z.string().min(1),
    rightId: z.string().min(1),
    winnerId: z.string().min(1),
    loserId: z.string().min(1),
    timestamp: z.number().finite(),
  })
  .refine(
    (record) =>
      record.winnerId !== record.loserId &&
      ((record.winnerId === record.leftId && record.loserId === record.rightId) ||
        (record.winnerId === record.rightId && record.loserId === record.leftId)),
    {
      message: "Comparison winnerId and loserId must match leftId and rightId",
    }
  );

export const sortingSessionStateSchema = z
  .object({
    version: z.literal(1),
    seed: z.number().int(),
    itemIds: z.array(z.string().min(1)),
    pairs: z.array(pairMatchupSchema),
    currentIndex: z.number().int().nonnegative(),
    history: z.array(comparisonRecordSchema),
  })
  .superRefine((data, ctx) => {
    if (data.currentIndex !== data.history.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "currentIndex must equal history.length",
        path: ["currentIndex"],
      });
    }
    if (data.currentIndex > data.pairs.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "currentIndex cannot exceed pairs.length",
        path: ["currentIndex"],
      });
    }
  });

export function serializeSessionState(state: SortingSessionState): string {
  const validated = sortingSessionStateSchema.parse(state);
  return JSON.stringify(validated);
}

export function deserializeSessionState(input: string | unknown): SortingSessionState {
  let raw: unknown = input;
  if (typeof input === "string") {
    try {
      raw = JSON.parse(input);
    } catch {
      throw new Error("Invalid JSON in serialized sorting session state");
    }
  }
  return sortingSessionStateSchema.parse(raw);
}
