---
name: collections-prisma
description: >-
  Prisma schema, dynamic collection filter builder, and strict ranking isolation
  rules for PostgreSQL/Supabase. Use when creating, updating, or debugging
  collections, filters, CollectionItem persistence, or Prisma queries.
---

# Skill: Dynamic Collections & Isolated Prisma Rankings

## Purpose
Define the PostgreSQL (Supabase) Prisma schema, dynamic collection filter engine, and strict ranking isolation guarantees in `prisma/` and `src/server/`.

## 1. Data Model (PostgreSQL via Prisma)
Core tables:
- `User`:
  - `id` (cuid/uuid PK)
  - `malUserId` (Int, unique)
  - `malUsername` (String)
  - `avatarUrl` (String?)
  - `lastSyncedAt` (DateTime?)
  - `createdAt`, `updatedAt`
- `MalToken`:
  - `id` (PK)
  - `userId` (unique FK -> `User`, cascade delete)
  - `accessTokenEncrypted` (String)
  - `refreshTokenEncrypted` (String)
  - `expiresAt` (DateTime)
  - `updatedAt`
- `AnimeEntry`:
  - `id` (PK)
  - `userId` (FK -> `User`, cascade delete)
  - `malAnimeId` (Int)
  - `titleMain` (String)
  - `titleEn` (String)
  - `titleJa` (String)
  - `posterUrl` (String?)
  - `season` (String? — `"Winter" | "Spring" | "Summer" | "Fall"`)
  - `seasonYear` (Int?)
  - `studios` (String[] — native Postgres text array)
  - `genres` (String[] — native Postgres text array)
  - `malScore` (Int — 1..10)
  - `malStatus` (String?)
  - `meanScore` (Float?)
  - `numEpisodes` (Int?)
  - `mediaType` (String?)
  - `syncedAt` (DateTime)
  - Unique constraint: `@@unique([userId, malAnimeId])`
  - Index on `[userId, malScore]`
- `Collection`:
  - `id` (PK)
  - `userId` (FK -> `User`, cascade delete)
  - `name` (String)
  - `description` (String?)
  - `filtersJson` (Json — Zod-validated `CollectionFilters`)
  - `createdAt`, `updatedAt`
- `CollectionItem`:
  - `id` (PK)
  - `collectionId` (FK -> `Collection`, cascade delete)
  - `animeEntryId` (FK -> `AnimeEntry`, cascade delete)
  - `rankScore` (Float, default `0`)
  - `rankPosition` (Int?)
  - `wins` (Int, default `0`)
  - `losses` (Int, default `0`)
  - `comparisonCount` (Int, default `0`)
  - `updatedAt`
  - Unique constraint: `@@unique([collectionId, animeEntryId])`
  - Index on `[collectionId, rankPosition]`
- `SortingSession`:
  - `id` (PK)
  - `collectionId` (unique FK -> `Collection`, cascade delete)
  - `stateJson` (Json — Zod-validated serialized `SortingSessionState` from `src/core/sorting/`)
  - `totalPairs` (Int)
  - `completedPairs` (Int)
  - `isCompleted` (Boolean, default `false`)
  - `updatedAt`

## 2. Strict Ranking Isolation Invariant
- `AnimeEntry` stores ONLY immutable/synced MAL metadata (`malScore`, titles, poster, season, studios, genres). It NEVER holds a ranking column.
- Every collection owns its own `CollectionItem` rows and its own `SortingSession`.
- Recording a pairwise comparison in Collection A updates ONLY `SortingSession(collectionId = A)` and `CollectionItem(collectionId = A)` inside a single Prisma `$transaction`.
- Collection B's `CollectionItem` rows and `SortingSession` are never touched.

## 3. Dynamic Filter Schema (`CollectionFilters`)
Validated with `zod`:
- `scores?: number[]` (e.g., `[7]`, or `[8, 9]`)
- `studios?: string[]` (match entries having ANY of the selected studios, or configurable `studioMode: "any" | "all"`, default `"any"`)
- `genres?: string[]` (match entries having ALL or ANY selected genres; default `"all"` for multi-tag narrowing like `Sci-Fi` + `Action`, configurable `genreMode: "any" | "all"`)
- `seasons?: ("Winter" | "Spring" | "Summer" | "Fall")[]`
- `yearMin?: number`
- `yearMax?: number`
- `search?: string` (case-insensitive substring across `titleMain`, `titleEn`, `titleJa`)

## 4. Supabase PostgreSQL Connection Tips
- Use `DATABASE_URL` (pooled or direct) and optional `DIRECT_URL` in `schema.prisma` for migrations if using Supabase Transaction Pooler (port 6543) vs Direct (port 5432).
- Never hardcode credentials or commit `.env`.
