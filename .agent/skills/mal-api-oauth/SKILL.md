---
name: mal-api-oauth
description: >-
  MyAnimeList API v2 OAuth2 PKCE (plain) authentication, AES-256-GCM encrypted
  token storage, HTTP-only session cookies, and paginated scored anime sync
  rules. Use when working on MAL auth, tokens, or anime list sync.
---

# Skill: MAL API v2 OAuth2 PKCE & Anime List Sync

## Purpose
Guide the implementation of MyAnimeList (MAL) API v2 authentication, encrypted token persistence, session cookie security, and paginated anime list synchronization in `src/lib/mal/` and `src/app/api/`.

## 1. OAuth2 PKCE Requirements (MAL API v2)
- MAL API v2 ONLY supports `code_challenge_method=plain` (NOT `S256`).
- `code_verifier`: cryptographically random URL-safe string between 43 and 128 characters (`[A-Za-z0-9._~-]`). Use 64+ chars (e.g., 48 random bytes base64url encoded -> 64 chars).
- `code_challenge`: identical to `code_verifier`.
- `state`: cryptographically random CSRF token (32 bytes hex/base64url), stored alongside `code_verifier` in an HTTP-only, `SameSite=Lax`, short-lived (10 min) signed cookie before redirecting to MAL.
- **Authorization endpoint:** `https://myanimelist.net/v1/oauth2/authorize`
  - Query params: `response_type=code`, `client_id`, `code_challenge`, `code_challenge_method=plain`, `state`, `redirect_uri`.
- **Token endpoint:** `https://myanimelist.net/v1/oauth2/token` (`application/x-www-form-urlencoded`)
  - Exchange grant: `client_id`, `client_secret` (optional/included if configured), `code`, `code_verifier`, `grant_type=authorization_code`, `redirect_uri`.
  - Refresh grant: `client_id`, `client_secret`, `grant_type=refresh_token`, `refresh_token`.
- **User profile endpoint:** `https://api.myanimelist.net/v2/users/@me` (`Authorization: Bearer <access_token>`).

## 2. Token Encryption & Session Security
- Encrypt both `accessToken` and `refreshToken` before saving to PostgreSQL using **AES-256-GCM**:
  - 32-byte key from `TOKEN_ENCRYPTION_KEY` (64 hex chars).
  - Fresh random 12-byte IV per encryption.
  - Persist `iv:authTag:ciphertext` (base64url encoded) as a single string.
  - Validate authTag on decrypt; throw explicit error on tamper or invalid format.
- Session cookie (`mal_ranker_session`):
  - HTTP-only, `SameSite=Lax`, `Secure` in production (`NODE_ENV === "production"`), path `/`.
  - HMAC-SHA256 signed payload (`userId`, `iat`, `exp`) using `SESSION_SECRET` with constant-time `crypto.timingSafeEqual` verification.

## 3. Paginated Anime List Sync
- **Endpoint:** `https://api.myanimelist.net/v2/users/@me/animelist`
- **Query params:**
  - `fields=list_status{score,status,updated_at},alternative_titles,start_season,studios,genres,mean,media_type,num_episodes`
  - `limit=1000` (max allowed by MAL API v2)
  - `nsfw=true` (optional; include all scored entries from user's list)
- Follow `paging.next` until exhausted (guard with max page safety cap, e.g. 50 pages).
- **Filtering:** Persist ONLY scored entries (`list_status.score > 0`).
- **Normalization rules:**
  - `titleMain`: `node.title`
  - `titleEn`: `node.alternative_titles?.en?.trim() || node.title` (fallback to main title)
  - `titleJa`: `node.alternative_titles?.ja?.trim() || node.title` (fallback to main title if Japanese title absent)
  - `posterUrl`: `node.main_picture?.large ?? node.main_picture?.medium ?? null`
  - `season`: map MAL season (`winter` | `spring` | `summer` | `fall`) to capitalized (`Winter` | `Spring` | `Summer` | `Fall`) + `seasonYear: number | null`.
  - `studios`: sorted unique array of studio names (`string[]`).
  - `genres`: sorted unique array of genre names (`string[]`).
- Validate every MAL API response with `zod` schemas before mapping.
- Remove or mark entries that are no longer scored (`score === 0`) when re-syncing? Preserve existing `CollectionItem` references safely by upserting scored entries and updating metadata without resetting collection ranks!
