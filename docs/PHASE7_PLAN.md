# Phase 7 Implementation Plan: Deploy (Vercel + Render + Free Persistent Store)

Source of truth: `docs/SPEC.md` (sections 11, 13, and 14).
Hosting decision in effect: **Option B — Vercel (static app) + Render (`adapters/node` WebSocket server and API)**. Cloudflare is dropped. Free tiers only; no service or key that requires a payment card; zero secrets in the repo or client code.

**Guardrails:**
- Do NOT run `npx vercel --prod` or deploy/configure Render until you explicitly approve the deploy step.
- Do NOT write Phase 7 code until you approve this plan and its resolutions.
- Zero new npm dependencies required (Upstash Redis REST uses Node 24 native `fetch`; route splitting uses `React.lazy` and `Suspense`).
- Keep `src/engine/**` and `src/room-core/**` pure and host-agnostic (zero Vercel/Render dependencies).
- Create or edit one file at a time; test each module right after creating it; keep `src/engine/**`, `src/room-core/**`, and `src/adapters/host/**` >= 90% line coverage.
- No emojis anywhere.

## Scope & Gaps Found in Current Repo

Checking the current code against `docs/SPEC.md` sections 13 and 14 turned up four items to complete before live deployment:

1. **External free-tier store (`SPEC.md` section 13):** `adapters/node/packCache.ts` currently ships in-memory `PackCache` and `GenerationCounterStore` only. A free Render restart wipes memory, resetting both AI pack cache and daily rate-limit counters.
   - Proposed free-tier store: **Upstash Redis** (free tier requires no payment card; 250 MB / 500K commands per month) accessed via its HTTPS REST API with Node 24 `fetch` (zero extra packages).
2. **`/health` ping on page load (`SPEC.md` section 13):** `src/adapters/wsClient.ts` already pings `/health` when joining a room WebSocket and triggers `"waking"` after 1.5 s during `createRemoteRoom`, but `src/App.tsx` does not pre-warm `/health` when the app first loads with `VITE_ROOM_SERVER_URL` set.
3. **Render Blueprint & env docs:** There is no `render.yaml` or `README.md` yet. `.env.example` needs `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (placeholders only).
4. **Bundle size for Lighthouse mobile >= 85 (`SPEC.md` section 14):** Current `dist/assets/index-C3bKzfWg.js` is `761.93 kB` (`206.11 kB` gzip) because all routes load eagerly in `src/App.tsx`. Lazy-loading non-home views with `React.lazy` + `Suspense` keeps the initial `/` payload small.

## Out of Scope for Phase 7

- Paid hosting tiers, custom domains requiring purchase, or any key requiring a payment card
- Cloudflare Workers / Durable Objects adapter (dropped)
- Exposing `packSource` in `RoomCore` to show `"AI made"` in `RoomLobby.tsx` (defer unless requested)
- Visual revamp (`docs/BACKLOG.md`)
- Any unapproved change to game rules or `public/packs/*.json`

## File Creation Order and Checkpoints

### Stage 1: Persistent Free-Tier Store (Upstash Redis REST)
1. `.env.example` (targeted edit) — Add placeholder `UPSTASH_REDIS_REST_URL=` and `UPSTASH_REDIS_REST_TOKEN=` under the server section (zero secrets).
2. `adapters/node/upstashStore.ts` — Implements `PackCache` and `GenerationCounterStore` via Upstash REST (`POST /pipeline` with `Authorization: Bearer <token>`, `10 s` timeout via `AbortSignal.timeout`):
   - `createUpstashPackCache(config)`: stores validated `Pack` JSON under `blind-deck:pack:<cacheKey>` (validated with `PackSchema` on read so corrupted entries safely return `null`).
   - `createUpstashCounterStore(config)`: atomically checks/increments `blind-deck:gen:global:<YYYY-MM-DD>` and `blind-deck:gen:ip:<YYYY-MM-DD>:<ip>` with `48 h` TTL via a Lua `EVAL` script (or rolls back if capped) so concurrent requests cannot race past `5/IP/day` or `LLM_GLOBAL_DAILY_CAP`, and restarts never reset counters.
   - `createPackStoresFromEnv(env)`: returns Upstash implementations when both `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are set; falls back to in-memory stores in dev/test; **fails closed (or warns loudly — see Resolution #2)** if `NODE_ENV=production` with `LLM_API_KEY` set and no external store configured.
3. `adapters/node/__tests__/upstashStore.test.ts` — Tests with mocked `fetch`: cache set/get/delete, corrupted JSON read returns `null`, counter increment within caps, per-IP `429` block, global cap `429` block, day-key rollover isolation, `48 h` TTL passed, timeout/network error behavior, and env factory selection.
4. `adapters/node/server.ts` (targeted edit) — Wire `createPackStoresFromEnv()` into `createGeneratePackService(...)` (keeping optional DI `options.generatePackService` for tests). Also allow `GET /health` to include `{ ok: true, rooms, persistentStore: boolean }` without leaking secrets or URLs.
5. `adapters/node/__tests__/server.test.ts` (targeted edit) — Verify `/health` reports `persistentStore` boolean and existing server E2E tests pass unchanged.
   - Commit: `Add Upstash Redis REST store for persistent AI cache and daily caps`

### Stage 2: Render Blueprint, `/health` Pre-Warm, and Route Code Splitting
6. `render.yaml` — Defines the free Render Node web service (`runtime: node`, `plan: free`, `buildCommand: npm ci && npm run validate:packs`, `startCommand: npm run room-server`, `healthCheckPath: /health`, `NODE_VERSION: 24`, `NODE_ENV: production`, `TRUST_PROXY: 1`, `ALLOWED_ORIGINS` / `LLM_*` / `UPSTASH_REDIS_REST_*` marked `sync: false` so no secrets live in git).
7. `src/lib/serverWarmup.ts` & `src/lib/__tests__/serverWarmup.test.ts` — Lightweight helper `pingServerHealth(serverUrl, options)` called once on page load when `getRoomServerUrl() !== null`:
   - Sends `GET <httpBase>/health` (`AbortSignal.timeout(60_000)` so Render cold start of 30-50 s finishes cleanly)
   - Transitions status through `"idle" | "waking" | "ready" | "error"` (shows `"waking"` after `1_500 ms` delay so fast responses never flicker)
   - Never blocks solo play, Daily Deck, or `/create` local builder.
8. `src/App.tsx` (targeted edit) —
   - Call `pingServerHealth` once in a `useEffect` when `getRoomServerUrl() !== null`, passing wake state into `HomeView` (subtle non-blocking `"Waking room server..."` pill inside the Play With Friends card).
   - Convert non-home route components (`CreatePackView`, `CustomPackSoloRunner`, `AuctionSoloView`, `AttackDefendSoloView`, `BriefcaseSoloView`, `BudgetSoloView`, `PlacementSoloView`, `DailyDeckView`, `PassAndPlayView`, `RoomView`) to `React.lazy` wrapped in `<Suspense>` with a clean loading fallback to trim initial `/` JS for Lighthouse mobile >= 85.
9. `src/components/HomeView.tsx` (targeted edit) — Render subtle `"Waking room server..."` / `"Room server ready"` status indicator inside the Play With Friends card only when `roomsEnabled` and `serverUrl` is configured.
10. `README.md` — Concise project overview, local development commands (solo, LAN rooms, tests, typecheck, build), env var table (no secrets), **exact manual deploy steps for Upstash, Render, and Vercel**, and the Phase 7 verification checklist (including verifying `CF-Connecting-IP` vs rightmost `X-Forwarded-For` on live Render, mobile-data 2-network room game, and Lighthouse mobile audit).
    - Verify: `npm run typecheck`, `npm run test:coverage`, `npm run build` (record new initial JS chunk size vs `761.93 kB`).
    - Commit: `Add render.yaml, /health pre-warm, lazy routes, and README deploy guide`

### Stage 3: User-Executed External Service Setup (Free Tiers)
Stopped before any live deploy until you complete or approve each step:
1. **Upstash Redis (optional if AI stays disabled, required before enabling `LLM_API_KEY` in prod):** Create a free Redis database (no card), copy `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.
2. **Render Web Service (free tier):** Connect the GitHub repo (or deploy via `render.yaml` Blueprint), set `ALLOWED_ORIGINS` to the exact Vercel production origin (`https://YOUR-DOMAIN`), set `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (and `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY` if enabling AI). Confirm `GET https://YOUR-RENDER-URL/health` returns `{"ok":true,...}`.
3. **Vercel Env Wiring + Redeploy (only on your approval):** Set `VITE_ROOM_SERVER_URL=https://YOUR-RENDER-URL` in Vercel project settings (Production), then run `npx vercel --prod`. Confirm no `LLM_*` or `UPSTASH_*` vars exist in Vercel.

### Stage 4: Phase 7 Gate Verification (Live)
1. **Header & IP check on live Render:** Trigger one test request and verify rate-limit IP extraction (`TRUST_PROXY=1`, `CF-Connecting-IP` vs rightmost `X-Forwarded-For` entry) works properly behind Render's proxy.
2. **Two-network mobile-data room game:** Phone A on mobile data (carrier A or hotspot/Wi-Fi), Phone B on a separate network (carrier B / mobile data) create, join, play a full round to results, and confirm cold-start `"Waking server..."` recovery after idle spin-down.
3. **Persistence check (if Upstash configured):** Generate 1 AI pack, trigger a Render manual restart, re-request the same topic -> verify cache hit (`cached: true`) and daily counter preserved across restart.
4. **Lighthouse mobile performance >= 85:** Run Lighthouse mobile audit (Chrome DevTools or CLI) against the live Vercel production URL (`/` and one solo route) and confirm Performance >= 85.
5. **Final audit & secret check:** Confirm zero `.env*` files, keys, or tokens are tracked or present in `dist/`.

## Resolutions to Confirm Before Stage 1

1. **External free store choice:** Use **Upstash Redis REST** (no card required on free tier, zero new npm dependencies via Node 24 `fetch`).
2. **Production guard when `LLM_API_KEY` is set without Upstash:** Log a loud startup warning and fall back to memory, OR fail closed on server boot?
   - Recommended: **fail closed** when `NODE_ENV=production` AND `LLM_API_KEY` is set AND Upstash vars are missing (matches `SPEC.md` section 13: counters and cache must persist across restarts), while still booting cleanly for room play when `LLM_API_KEY` is unset.
3. **Code splitting:** Apply `React.lazy` + `<Suspense>` to non-home routes in `src/App.tsx` now (Stage 2) so the initial bundle is small before measuring Lighthouse mobile >= 85.
4. **Live deploy execution:** Keep Render and Vercel deploys manual / approval-gated (Stage 3). Note: Render needs the repo pushed to GitHub (or another connected git remote); verify your git remote setup before Stage 3.
5. **Deferred items:** Leave `RoomLobby.tsx` `"AI made"` badge and `RoomGame.tsx:227` 6-char name clipping out of Phase 7 unless you want them included.

## Phase 7 Gate Checklist

- `npm run typecheck`, `npm run test:coverage` (`>= 90%` lines on `engine`, `room-core`, `adapters/host`), and `npm run build` pass.
- `render.yaml`, `.env.example`, and `README.md` committed with zero secrets.
- `GET /health` pre-warms Render on page load with a non-blocking `"Waking room server..."` state.
- Initial `/` JS chunk significantly smaller than `761.93 kB` via `React.lazy`.
- Upstash Redis REST adapter persists AI cache and daily caps across restarts (verified by unit tests in Stage 1 and live restart test in Stage 4).
- Full room game completes over mobile data on two separate networks.
- Lighthouse mobile performance score is **at least 85**.
