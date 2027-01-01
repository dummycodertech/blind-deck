# Phase 6 Implementation Plan: AI Pack Generator (`POST /api/generate-pack`)

Source of truth: `docs/SPEC.md` (sections 4, 9, 11, 13, and 14).
Hosting decision in effect: Option B (Vercel static app + Render `adapters/node` API). Zero paid services; free tiers only; zero secrets in the repo or client code.

**Guardrails:**
- Do NOT run `npx vercel --prod` or configure Render yet.
- Commit `.env.example` only — NEVER commit a `.env` file or API key.
- Do NOT write Phase 6 code until this plan and its resolutions are approved.
- Zero new npm dependencies required (uses Node 24 built-in `fetch`, existing `zod`, and existing pack validators).
- Create or edit one file at a time; test each module right after creating it; keep `src/engine/**`, `src/room-core/**`, and `src/adapters/host/**` >= 90% line coverage.
- No emojis anywhere.

## Scope

In scope:
- `.env.example` documenting server (`LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_GLOBAL_DAILY_CAP`, `ALLOWED_ORIGINS`, `TRUST_PROXY`, `PORT`, `HOST`, `NODE_ENV`) and client (`VITE_ROOM_SERVER_URL`, `VITE_ROOM_TRANSPORT`) variables — placeholder values only
- Pure shared validation for `ai_cached` packs (`adapters/node/aiValidator.ts`): reuses `PackSchema`, `checkEntityPoolTierMinimums`, and `checkBlueprintObjectivePowerScores` directly (forcing `source: "ai_cached"` and normalized slug/id)
- `PackCache` and `GenerationCounterStore` interfaces (`adapters/node/packCache.ts`) with in-memory implementations for dev/tests (ready to swap for free Redis/KV on Render in Phase 7 since restarts wipe memory)
- Provider-agnostic LLM client (`adapters/node/llmClient.ts`): reads `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`, optional `LLM_BASE_URL`; supports `"gemini"` (Google AI Studio REST) and `"openai_compatible"` (e.g. Groq/OpenRouter/local Ollama free endpoints); passes `topic` strictly as JSON data in the user message, NEVER concatenated into the system prompt; enforces strict request timeout (`25 s`)
- `generatePackService` (`adapters/node/generatePack.ts`):
  - Validates request body `{ topic, modeType, regenerate? }` with zod (`topic` trimmed, `1-60` chars)
  - Normalizes slug via `slugifyIdentifier`
  - Checks `PackCache` (returns cached pack immediately with **zero** LLM calls unless `regenerate: true` is explicitly requested and allowed under rate limits)
  - Enforces **5 generations per IP per day** + **global daily cap** (`LLM_GLOBAL_DAILY_CAP`, default `100`, below provider free quota) using UTC `YYYY-MM-DD` bucket; returns `429` with `"Try a ready-made pack"` when capped
  - Validates generated JSON against zod + Section 9 (`entity_pool`: `30-50` items, `tier5 >= 6`, `tier4 >= 8`, `tier3 >= 8`, `tier2 >= 4`, `traps >= 4` excluding sabotage) or Section 4 (`slot_blueprint`: `4-5` slots, `6-10` options/slot, costs `1-5`)
  - Retries **once** on validation failure, passing the zod/count validation errors back as data
  - Caches valid pack and returns `{ ok: true, pack, cached, regenerated }`
- Server endpoint wiring in `adapters/node/server.ts`:
  - `POST /api/generate-pack` with CORS/Origin check, `64 KB` body cap, `resolveClientIp(req, trustProxy)`, clean `400`/`403`/`429`/`422`/`502`/`503` responses (returning `503` `"AI generator is not configured"` if `LLM_API_KEY` is unset, never crashing server boot!)
  - `POST /api/report-pack` lightweight stub/log handler (validates `{ slug, reason }`, logs non-PII structured report count so `"Report"` button has a real server endpoint without storing personal data)
- Client API helper (`src/lib/aiPackClient.ts`) & UI inside `CreatePackView.tsx` (and `"AI made"` badge in `CustomPackSoloRunner.tsx` / `RoomLobby.tsx`):
  - Gated cleanly behind `getRoomServerUrl() !== null` (never shown as broken on Vercel without a backend!)
  - Shows `"AI made"` label on `source === "ai_cached"` packs
  - Provides **Report** and **Regenerate** buttons
  - Shows `"Try a ready-made pack"` explicitly on HTTP `429`
- Tests proving the Phase 6 Gate: **10 varied topics** produce valid packs via mocked provider (covering both `entity_pool` and `slot_blueprint`, retry-on-first-invalid recovery, prompt-injection safety where topic stays in data field), cache hit makes **0** model calls, per-IP `5/day` limit and global daily cap enforce HTTP `429`.

Out of scope for Phase 6:
- Live Render deployment & persistent external Redis/Upstash store wiring (Phase 7)
- Paid LLM APIs or keys requiring a payment card
- Automated real-network CI calls to live LLMs (live smoke test checklist provided for the user when they plug in a free key)
- Visual revamp (`docs/BACKLOG.md`)

## File Creation Order and Commit Checkpoints

### Stage 1: Env Template, Cache/Counters, Validator, and LLM Client
1. `.env.example` — Placeholder env var documentation only (zero secrets).
2. `adapters/node/packCache.ts` — `PackCache` (`get`, `set`, `delete`) and `GenerationCounterStore` (`incrementAndCheck`) interfaces + in-memory implementations keyed by UTC day `YYYY-MM-DD`.
3. `adapters/node/aiValidator.ts` — `validateAiGeneratedPack(raw, { slug, modeType })` reusing `PackSchema`, `checkEntityPoolTierMinimums`, and `checkBlueprintObjectivePowerScores`, plus forcing `source: "ai_cached"`.
4. `adapters/node/llmClient.ts` — `createLlmClientFromEnv()`, system prompt constant (matching SPEC section 11 intent), safe JSON extraction, `gemini` and `openai_compatible` free-tier REST adapters, `25 s` timeout via `AbortSignal.timeout`.
5. `adapters/node/generatePack.ts` — Orchestrator implementing validate -> cache check -> quota check -> call LLM -> validate -> single retry with validation errors -> cache -> return.
6. `adapters/node/__tests__/generatePack.test.ts` — Tests **10 varied topics** (mix of `entity_pool` and `slot_blueprint`), cache hit = 0 model calls, retry-once recovery, double-failure returns `422`, per-IP 5/day `429`, global daily cap `429`, topic-as-data isolation (prompt injection string stays inside user payload, never system prompt), and unconfigured API key returns `503`.
   - Commit: `Add Phase 6 AI pack generator core, cache, limits, and tests`

### Stage 2: HTTP Endpoint Wiring in `adapters/node/server.ts`
7. `adapters/node/server.ts` (targeted edit) — Add `POST /api/generate-pack` and `POST /api/report-pack` with `Origin` check, `resolveClientIp`, `64 KB` JSON body limit, and optional injected `generatePackService` for clean E2E tests.
8. `adapters/node/__tests__/server.test.ts` (targeted edit) — Add E2E HTTP tests for `/api/generate-pack` (`200`, cache hit, `400` bad topic, `429` with `"Try a ready-made pack"`, `503` unconfigured, `403` blocked origin) and `/api/report-pack`.
   - Commit: `Expose POST /api/generate-pack and /api/report-pack on Node server`

### Stage 3: Client Helper, `"AI made"` Badge, and Report/Regenerate UI
9. `src/lib/aiPackClient.ts` & `src/lib/__tests__/aiPackClient.test.ts` — Typed `fetch` wrapper for `/api/generate-pack` and `/api/report-pack` handling `429` (`"Try a ready-made pack"`), `503`, and network errors cleanly.
10. `src/components/CreatePackView.tsx`, `src/components/CustomPackSoloRunner.tsx`, `src/components/RoomLobby.tsx` (targeted edits):
    - Show `"Generate with AI"` card in `CreatePackView` when `getRoomServerUrl() !== null` (topic input `<= 60` chars, `Entity Pool` / `Slot Blueprint` toggle, Generate / Regenerate / Report buttons, clear `"Try a ready-made pack"` on 429).
    - Display `"AI made"` badge wherever `pack.source === "ai_cached"` appears.
    - Note: preserve `source: "ai_cached"` in preview/badge (only normalize to `"private_custom"` on manual user edits — see Resolution #4).
    - Verify: `npm run typecheck`, `npm run test:coverage`, `npm run build`, static security/purity/emoji audit.
    - Commit: `Add AI pack generator client UI with AI made badge and report/regenerate`

## Spec Gaps and Proposed Resolutions for Phase 6

1. **Unconfigured `LLM_API_KEY` server behavior (11 & 13):** Room WebSocket server must still boot cleanly for room play even when `LLM_API_KEY` is unset; `POST /api/generate-pack` returns HTTP `503` (`AI_NOT_CONFIGURED`).
2. **`regenerate: true` vs cache & rate limits (11):** Explicit `regenerate` bypasses reading the cache, still counts against the `5/IP/day` and global daily limits, and overwrites the cache entry only if the regenerated pack passes full zod + tier-count validation.
3. **Provider format (11):** Support `LLM_PROVIDER=gemini` (Google AI Studio free tier) and `LLM_PROVIDER=openai_compatible` (Groq/OpenRouter/etc. free tiers via `LLM_BASE_URL`), with zero hardcoded provider names or keys in client code.
4. **`ai_cached` label preservation (10 vs 11):** Keep `source: "ai_cached"` when viewing/playing/exporting an unmodified AI-generated pack so the `"AI made"` badge stays visible; if the user edits items in `/create`, `validateCustomPack` marks the edited copy `"private_custom"`.
5. **Global daily cap default (11):** Default `LLM_GLOBAL_DAILY_CAP` to `100` (configurable via env var to stay below the chosen free provider's daily quota).
6. **Report endpoint (11):** `POST /api/report-pack` validates `{ slug, reason }` (max 200 chars), rate-limits by IP, and records an in-memory count + structured non-PII log so the Report button works without storing user info or adding a database before Phase 7.
7. **Live LLM smoke test (14):** Automated tests prove all contracts deterministically with a mocked provider; plugging in a real free-tier `LLM_API_KEY` to test 10 live topics is deferred to the user / Phase 7 Render setup.

## Phase 6 Gate Verification Checklist

- `.env.example` committed; zero real API keys or `.env` files in repo or client bundle.
- 10 varied topics (both `entity_pool` and `slot_blueprint`) pass full zod + Section 9 / Section 4 validation.
- Retry-once mechanism recovers when the first LLM response fails validation.
- Cache hit makes `0` model calls.
- Per-IP `5/day` limit and global daily cap return HTTP `429` with `"Try a ready-made pack"`.
- Prompt-injection topic stays strictly inside the user data field, never in the system prompt.
- `src/engine/**`, `src/room-core/**`, and `src/adapters/host/**` remain >= 90% line coverage.
- `npm run typecheck`, `npm run test:coverage`, and `npm run build` all pass.
- Stop at Phase 6 Gate before Phase 7 (Render deployment).
