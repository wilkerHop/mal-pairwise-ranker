---
name: pairwise-sorting
description: >-
  Pure TypeScript exhaustive all-pairs sorting engine, deterministic seeded
  shuffling, lossless undo, tournament tiebreaking, item reconciliation, and
  Zod state serialization. Use when modifying src/core/sorting/ or sorting flows.
---

# Skill: Exhaustive Pairwise Sorting Engine (`src/core/sorting/`)

## Purpose
Define the architecture, algorithms, invariants, and serialization rules for the pure TypeScript pairwise sorting engine.

## 1. Strict Purity Boundary
- `src/core/sorting/` MUST have **zero imports** from React, Next.js, Prisma, Node-only crypto/fs APIs, or browser globals (`window`, `document`).
- Only pure TypeScript + `zod` (for serialized session validation) are permitted.
- Target >= 90% test coverage (statements, branches, functions, lines) in Vitest.

## 2. Exhaustive All-Pairs Model
- Given $N$ distinct item IDs in a collection, there are exactly $T = \frac{N(N-1)}{2}$ unordered pairs $\{a, b\}$ ($a \neq b$).
- Each unordered pair is represented canonically (e.g., `pairKey(a, b)` sorted lexicographically so `[a, b]` and `[b, a]` collide to the same pair).
- When initializing a session:
  - Generate all $\frac{N(N-1)}{2}$ pairs.
  - Shuffle pair order and left/right card presentation deterministically using a seeded PRNG (e.g., Mulberry32) so tests are reproducible and users don't see biased ordering (e.g., same anime stuck on the left repeatedly).
  - For $N \le 1$, total pairs is `0` and the session is immediately `completed`.

## 3. Recording Choices, Undo, & Ranking Derivation
- **Choice (`recordChoice(state, winnerId)`):**
  - Validates that the session is not completed and `winnerId` is either `currentPair.leftId` or `currentPair.rightId`.
  - Appends a `ComparisonRecord` (`leftId`, `rightId`, `winnerId`, `loserId`, `timestamp`) to `history`.
  - Advances `currentIndex` by 1.
  - Returns a **new immutable state** (never mutates input state).
- **Undo (`undoLastChoice(state)`):**
  - If `history` is empty, returns state unchanged (or no-op).
  - Pops the last `ComparisonRecord`, decrements `currentIndex` by 1, and recomputes rankings cleanly from `history`.
- **Ranking Computation (`computeRankings(itemIds, history)`):**
  - Derived deterministically from `history` (making undo 100% lossless and exact!):
  - Primary score: **Win rate / Elo-like or Win-Count + Opponent Strength (Copeland / Bradley-Terry / Head-to-Head)**!
    - Specifically: compute `wins`, `losses`, `comparisons`, `winRate`, and a normalized `rankScore` (e.g., base `1000` + deterministic Elo replay across `history` OR `wins * 100 + Buchholz/Sonneborn-Berger opponent win-sum` — let's use **Wins as primary**, **Head-to-Head direct winner** for 2-way ties, **Sonneborn-Berger (sum of wins of defeated opponents)** for multi-way ties, and **stable itemId** as final deterministic tiebreaker, PLUS an intuitive `rankScore` combining win ratio and strength-of-schedule scaled to `0..1000`).
    - Every choice updates `rankScore`, `wins`, `losses`, `comparisonCount`, and `rankPosition` (`1..N`).

## 4. State Serialization & Collection Sync Reconciliation
- Serialize/deserialize session state via `serializeSessionState` / `deserializeSessionState` backed by a strict `zod` schema (versioned: `version: 1`).
- **Reconciliation (`reconcileSessionItems(state, newItemIds, seed)`):**
  - If a collection's items change after a MAL re-sync (new anime added or removed):
    - Filter out pairs & history involving removed items.
    - Keep all already-completed comparisons between surviving items intact.
    - Append newly needed pairs involving newly added items (shuffled with `seed`) without forcing the user to redo past comparisons!
