import { z } from "zod";
import { createSortingSession } from "./engine";
import type {
  CompactHistoryTuple,
  CompactSortingSessionState,
  ComparisonRecord,
  PairMatchup,
  SortingSessionState,
} from "./types";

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

const compactHistoryTupleSchema = z.tuple([
  z.number().int().nonnegative(),
  z.number().int().nonnegative(),
  z.union([z.literal(0), z.literal(1)]),
  z.number().finite(),
]);

export const compactSortingSessionStateSchema = z
  .object({
    version: z.literal(2),
    seed: z.number().int(),
    itemIds: z.array(z.string().min(1)),
    currentIndex: z.number().int().nonnegative(),
    history: z.array(compactHistoryTupleSchema),
    customPairs: z.array(z.number().int().nonnegative()).optional(),
  })
  .superRefine((data, ctx) => {
    const itemCount = data.itemIds.length;
    if (data.currentIndex !== data.history.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "currentIndex must equal history.length",
        path: ["currentIndex"],
      });
    }

    if (data.customPairs && data.customPairs.length % 2 !== 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "customPairs must contain an even number of indices",
        path: ["customPairs"],
      });
    }

    const totalPairs = data.customPairs
      ? Math.floor(data.customPairs.length / 2)
      : itemCount < 2
        ? 0
        : (itemCount * (itemCount - 1)) / 2;

    if (data.currentIndex > totalPairs) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "currentIndex cannot exceed total pairs",
        path: ["currentIndex"],
      });
    }

    for (let i = 0; i < data.history.length; i += 1) {
      const tuple = data.history[i]!;
      if (tuple[0] >= itemCount || tuple[1] >= itemCount || tuple[0] === tuple[1]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "History item indices must be valid and distinct",
          path: ["history", i],
        });
        break;
      }
    }

    if (data.customPairs) {
      for (let i = 0; i + 1 < data.customPairs.length; i += 2) {
        const left = data.customPairs[i]!;
        const right = data.customPairs[i + 1]!;
        if (left >= itemCount || right >= itemCount || left === right) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "customPairs item indices must be valid and distinct",
            path: ["customPairs", i],
          });
          break;
        }
      }
    }
  });

function pairsMatchDeterministic(
  itemIds: readonly string[],
  seed: number,
  pairs: readonly PairMatchup[]
): boolean {
  const expected = createSortingSession(itemIds, seed).pairs;
  if (expected.length !== pairs.length) {
    return false;
  }
  for (let i = 0; i < expected.length; i += 1) {
    const exp = expected[i]!;
    const actual = pairs[i]!;
    if (exp.leftId !== actual.leftId || exp.rightId !== actual.rightId) {
      return false;
    }
  }
  return true;
}

export function toCompactSessionState(state: SortingSessionState): CompactSortingSessionState {
  const indexById = new Map<string, number>();
  for (let i = 0; i < state.itemIds.length; i += 1) {
    indexById.set(state.itemIds[i]!, i);
  }

  const history: CompactHistoryTuple[] = state.history.map((record) => {
    const leftIdx = indexById.get(record.leftId);
    const rightIdx = indexById.get(record.rightId);
    if (leftIdx === undefined || rightIdx === undefined) {
      throw new Error("Cannot compact session state: history references unknown itemId");
    }
    const winnerSide: 0 | 1 = record.winnerId === record.leftId ? 0 : 1;
    return [leftIdx, rightIdx, winnerSide, record.timestamp];
  });

  if (pairsMatchDeterministic(state.itemIds, state.seed, state.pairs)) {
    return {
      version: 2,
      seed: state.seed,
      itemIds: [...state.itemIds],
      currentIndex: state.currentIndex,
      history,
    };
  }

  const customPairs: number[] = new Array<number>(state.pairs.length * 2);
  for (let i = 0; i < state.pairs.length; i += 1) {
    const pair = state.pairs[i]!;
    const leftIdx = indexById.get(pair.leftId);
    const rightIdx = indexById.get(pair.rightId);
    if (leftIdx === undefined || rightIdx === undefined) {
      throw new Error("Cannot compact session state: pair references unknown itemId");
    }
    customPairs[i * 2] = leftIdx;
    customPairs[i * 2 + 1] = rightIdx;
  }

  return {
    version: 2,
    seed: state.seed,
    itemIds: [...state.itemIds],
    currentIndex: state.currentIndex,
    history,
    customPairs,
  };
}

function expandCompactSessionState(compact: CompactSortingSessionState): SortingSessionState {
  const pairs: PairMatchup[] = compact.customPairs
    ? Array.from({ length: compact.customPairs.length / 2 }, (_, idx) => ({
        leftId: compact.itemIds[compact.customPairs![idx * 2]!]!,
        rightId: compact.itemIds[compact.customPairs![idx * 2 + 1]!]!,
      }))
    : [...createSortingSession(compact.itemIds, compact.seed).pairs];

  const history: ComparisonRecord[] = compact.history.map(([leftIdx, rightIdx, winnerSide, ts]) => {
    const leftId = compact.itemIds[leftIdx]!;
    const rightId = compact.itemIds[rightIdx]!;
    return {
      leftId,
      rightId,
      winnerId: winnerSide === 0 ? leftId : rightId,
      loserId: winnerSide === 0 ? rightId : leftId,
      timestamp: ts,
    };
  });

  return {
    version: 1,
    seed: compact.seed,
    itemIds: [...compact.itemIds],
    pairs,
    currentIndex: compact.currentIndex,
    history,
  };
}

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

  if (
    typeof raw === "object" &&
    raw !== null &&
    "version" in raw &&
    (raw as { version?: unknown }).version === 2
  ) {
    const parsedCompact = compactSortingSessionStateSchema.parse(raw);
    return expandCompactSessionState(parsedCompact);
  }

  return sortingSessionStateSchema.parse(raw);
}
