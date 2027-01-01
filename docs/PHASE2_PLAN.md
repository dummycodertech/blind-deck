# Phase 2 Implementation Plan: Rooms, Pass-and-Play, and Daily Deck

Source of truth: `docs/SPEC.md` (sections 3.1, 4, 5, 6.2, 7, 8, 12, 13, and 14).
Hosting decision in effect: Option B (Vercel static app + Render `adapters/node` server). `RoomCore` stays completely host-agnostic.

**Hard guardrails for Phase 2:**
- Do NOT write Phase 2 code until the user approves this plan and the proposed spec resolutions below.
- Hide all room entry points in the live UI unless `VITE_ROOM_SERVER_URL` is set (non-empty trimmed string). On direct navigation to `/room/:code` when unset, render a clean "Rooms are not enabled on this deployment" view with no WebSocket connection attempt.
- Do NOT run `npx vercel --prod` during Phase 2 without explicit user approval.
- Do NOT set up Render in Phase 2 (`adapters/node` must stay LAN-runnable and Render-ready with `/health` and CORS allowlist, without provisioning Render yet).
- Query the npm registry for current stable versions of `ws` and `@types/ws` before installing; commit `package-lock.json`.
- Create or edit one file at a time. Write each module's test immediately after the module, run it before moving on, and commit after each module passes.
- `src/room-core/` and `src/protocol/` are pure (no React, DOM, network, `Date.now`, `Math.random`, or `setTimeout`).
- `src/room-core/` needs >= 90% line coverage (add threshold to `vite.config.ts`).
- No emojis in code, comments, UI copy, commit messages, or logs.

## Scope

In scope:
- `src/room-core/` pure room state machine, view projection (secret/seed leak protection), deck rating helper, voting, disconnect grace, host migration, empty-room deletion, rematch
- `src/protocol/` zod discriminated unions for client/server messages, error codes, 64 KB payload constant, rate-limit constants
- `src/adapters/local/` BroadcastChannel + `localStorage` room state + `sessionStorage` `rejoinToken` transport for same-browser multi-tab testing
- `adapters/node/` Node + `ws` LAN-runnable WebSocket + HTTP server (`/health`, `POST /api/rooms`, CORS allowlist, 64 KB cap, 10 msg/s rate limit, WS ping/pong heartbeat for sleeping phones), plus a separate `tsconfig.server.json`
- Client transport interface and WebSocket client with auto-reconnect on `visibilitychange` / `online` and `rejoinToken` persistence
- Lobby UI (`/room/:code`), synchronized 3 s reveals, live match percentage, voting / 2-player Deck Rating comparison, results with seed reveal + rematch + mode/pack/timer config
- Rejoin UX and graceful disconnect/host-migration indicators
- Pass-and-play (in-memory `RoomCore` with `"Pass to <name>"` cover screen, zero network)
- Daily Deck (`/daily`, `Asia/Kolkata` timezone constant, deterministic curated pack rotation, letter-only result text `Daily YYYY-MM-DD  K K C ...`, persisted daily completion)
- Feature-flag gating of all room entry points via `VITE_ROOM_SERVER_URL`

Out of scope for Phase 2:
- `auction`, `attack_defend`, `blind_top`, `blind_tier`, `briefcase`, `budget` engines (Phases 3-4)
- `/create` private custom pack builder and `uploadPack` execution (Phase 5)
- AI pack generator (Phase 6)
- Render provisioning and final production wiring (Phase 7)
- Visual revamp (deferred in `docs/BACKLOG.md`)

## Dependencies to Verify Against npm Registry (After Plan Approval)

- Runtime (or root workspace dependency for `adapters/node`): `ws`
- Dev: `@types/ws`
- No extra client router or state libraries. Reuse existing `zod`, `zustand`, `motion`, `vitest`, `fast-check`.
- Reuse Node 24 native TypeScript stripping for `adapters/node` (or check if `ws` + ESM imports work cleanly under `node adapters/node/server.ts`; if a build step is cleaner for Render later, keep `tsconfig.server.json` strict either way).

## Build Order, File Creation Sequence, and Commit Checkpoints

Strict order requested:
1. RoomCore
2. Protocol
3. Local adapter
4. Node adapter
5. Lobby and synchronized reveals
6. Rejoin
7. Pass-and-play and Daily Deck

### Stage 0: Coverage, Server Config, and Node Import Check
1. `vite.config.ts` (targeted edit) — Extend Vitest coverage `include` to cover `src/room-core/**/*.ts`, `src/protocol/**/*.ts`, `src/adapters/local/**/*.ts`, and `src/adapters/host/**/*.ts`, and add `thresholds: { "src/room-core/**": { lines: 90 } }`.
2. `tsconfig.server.json` — Strict Node-only TS config covering `adapters/node`, `src/room-core`, `src/protocol`, `src/adapters/host`, `src/engine`, and `src/schemas` (no `DOM` lib) so server code cannot accidentally touch browser globals, and browser code cannot accidentally pull in `ws` or `node:http`.
3. `package.json` (targeted edit) — Include `tsc -p tsconfig.server.json --noEmit` in `npm run typecheck`.
4. Smoke check (command, no file): verify plain `node` (v24 native TS execution) can import `src/engine/sampler.ts`, `src/engine/twoBucket.ts`, and `src/schemas/pack.ts` directly with zero errors.
   - Commit: `Add RoomCore coverage threshold, server tsconfig, and typecheck`

### Stage 1: RoomCore (Pure Reducer)
3. `src/room-core/types.ts` — Plain JSON types for `RoomPhase` (`lobby | countdown | collecting | reveal | showdown | voting | results`), `RoomConfig` (`mode`, `packSlug`, `turnTimerSec: 10 | 20 | 30 | null`), `RoomParticipant` (player/spectator, `joinedAt`, `orderSeq`, `connected`, `connectionId`, `ready`, `leftMidGame`, `autoPlay`, `graceUntil`, `rejoinToken`), `RoomRoundReveal`, `RoomVotingState`, `RoomResults`, `RoomState` (including `paused`, `emptyDeleteAt`, `hostMigrateAt`), `RoomEvent` (with `connectionId` on `disconnect`/`join`, plus `advance`), `RoomOutbound`, `RoomReduceResult`, `RoomError`, and per-phase whitelisted `RoomView` DTOs.
   - Commit: `Add RoomCore state, event, and view types`
4. `src/room-core/rating.ts` — Pure helpers: `effectiveTier(item)` (`sabotage ? 0 : tier`), `computeDeckRating(items)` (sum of `effectiveTier`), and `computeMatchStats(state, viewerId)` (card-level and cumulative friend match percentage for Keep/Cut, excluding players who explicitly left mid-game).
5. `src/room-core/__tests__/rating.test.ts` — Tests `effectiveTier` with and without `sabotage`, `computeDeckRating`, and match % edge cases (2 players, 8 players, unanimous vs split, 1 active player, excluded left player).
   - Verify: run `rating.test.ts`.
   - Commit: `Add room rating and match percentage helpers`
6. `src/room-core/view.ts` — Pure `buildRoomView(state, viewerId)` using strict per-phase whitelisting:
   - Never includes `seed`, future deck items, `tier`, `sabotage`, or other players' active choices during `lobby | countdown | collecting | reveal`.
   - `collecting` exposes only `lockedIn: boolean` per player (plus `paused: boolean`).
   - `reveal` exposes choices for the just-completed card only, plus match %, never future cards or `tier`/`sabotage`.
   - `showdown` exposes all active players' 5 kept and 5 missed items (excluding players who explicitly left mid-game), with `tier`/`sabotage` revealed because all games are over, plus cumulative match %.
   - `voting` keeps all active players' builds visible alongside the vote status (never leaking who voted for whom before `results`).
   - `results` is the ONLY phase exposing `seed`, plus winner(s), vote tally or Deck Rating comparison (marked `basis` / opinion disclaimer), excluding players who explicitly left mid-game.
   - Never exposes any player's `rejoinToken` or `connectionId` to any viewer.
7. `src/room-core/__tests__/view.test.ts` — Serialized leak test across every phase asserting zero `seed`, zero future item IDs, zero `tier`/`sabotage`/`powerScore` before `showdown`/`results`, zero secret choices during `collecting`, zero `rejoinToken`/`connectionId` strings in any view, and builds still visible during `voting`.
   - Verify: run `view.test.ts`.
   - Commit: `Add leak-proof RoomView projection and tests`
8. `src/room-core/roomCore.ts` — Pure `createRoomState(params)` and `roomReduce(state, event, now): { state, outbox, alarmAt }`:
   - Zero timers, zero `Date.now`, zero `Math.random`.
   - Sets `emptyDeleteAt = now + 600_000` immediately when the room is created; clears it once any participant is connected; resets it whenever the last connection closes.
   - `alarmAt` is always the minimum of active deadlines: `emptyDeleteAt` (`now + 600_000`), and when NOT paused: `phaseEndsAt` (3 s countdown, turn deadline, 3 s reveal, 60 s showdown, 30 s voting), all active `graceUntil` (`now + 30_000`), and `hostMigrateAt` (`now + 60_000`).
   - If a game is active (`countdown | collecting | reveal | showdown | voting`) and zero seated active players remain connected, set `paused = true`: freeze turn timers, grace expiry, and auto-actions (recording `pausedAt` and shifting remaining phase/grace durations forward on resume), leaving ONLY `emptyDeleteAt` active.
   - Enforces max 8 players / 12 spectators; late joiners spectate until rematch; trimmed unique names (1-16 chars).
   - Requires >= 2 players to start; auto-locks forced players during `collecting` (and runs the 3 s `reveal` even when all players are forced on card 10).
   - `showdown` ends when the host sends `advance` OR after `60 s`; `voting` lasts `30 s` (advances immediately once all eligible voters vote; unvoted voters abstain) and keeps all builds visible.
   - Rejects stale `turn`, invalid actions, non-host `configure`/`start`/`advance`/`rematch`, duplicate votes, self votes, and votes by left players.
   - Disconnect carries `connectionId`: if `participant.connectionId !== event.connectionId`, ignore the stale close event. A new `join` with matching `rejoinToken` replaces `connectionId`, clears `graceUntil` and `autoPlay`, resumes if the room was paused, and restores seat and choices.
   - Disconnect grace (30 s -> `autoPlay = true` and immediate seeded `autoAction` via `${room.seed}:auto:${turn}:${playerId}` if unlocked in `collecting` and not paused).
   - Explicit player `leave` mid-game marks `leftMidGame = true` and removes them from auto-play, voting, and results (if active players drop to `<= 1`, skip voting and go to `results`; if voters drop from 3+ to 2 mid-voting, fall back to Deck Rating comparison).
   - Host migration: 60 s after silent host disconnect (or immediately on explicit host `leave`), longest-present connected player (`joinedAt`, tie-break `orderSeq`) becomes host. Never migrate to a disconnected player.
   - Empty-room deletion: 10 min after creation (if never joined) or after the last connection closes, emits `{ type: "deleteRoom" }` outbox event and marks room deleted.
   - Rematch resets round state with a new seed, keeps room code, promotes waiting spectators FIFO up to 8 players (`ready: false`), removes players who explicitly left, supports mode/pack/timer change.
9. `src/room-core/__tests__/roomCore.test.ts` — Exhaustive tests for:
   - Full lobby -> countdown -> 10x(collecting -> reveal) -> showdown -> host `advance` (and 60 s auto-advance) -> voting (30 s, builds visible) -> results -> rematch lifecycle
   - Forced move auto-lock (including all players forced on card 10)
   - Timeout `autoAction` determinism seeded by `room.seed`, `turn`, `playerId`
   - Pause when all seated players disconnect (no turn timers or auto-actions, only `emptyDeleteAt` runs) and clean resume on reconnect
   - Stale `connectionId` disconnect ignored after replacement socket rejoins with same `rejoinToken`
   - Reconnect within 30 s and after 30 s grace expiry (restores seat & choices, clears `autoPlay`)
   - Explicit player `leave` mid-game removes them from auto-play, voting, and results
   - Host migration after 60 s silent disconnect, immediate on explicit leave, deterministic tie-breaking, no migration to disconnected players
   - Empty-room deletion deadline set at room creation, 10 min cleanup, and cancellation on connect
   - Stale `turn` rejection, duplicate vote rejection, self-vote rejection, non-host `advance` rejection, spectator vote acceptance
   - 2-player / 0-spectator voting skip -> Deck Rating; mid-voting drop 3 -> 2 fallback; drop to 1 player -> immediate results
   - Name validation (trimmed, 1-16 chars, uniqueness), capacity limits (8 players, 12 spectators), late-joiner spectating & rematch promotion
   - Exact `alarmAt` minimum across simultaneous deadlines
   - Verify: run `npm run test:coverage` and confirm `src/room-core/**` >= 90% line coverage.
   - Commit: `Add pure RoomCore reducer and comprehensive tests`

### Stage 2: Protocol
10. `src/protocol/messages.ts` — Pure zod discriminated unions and constants:
    - `MAX_MESSAGE_BYTES = 65_536` (64 KB)
    - `MAX_MESSAGES_PER_SECOND = 10`
    - Client messages: `join` (optional `rejoinToken`, name optional when rejoining with token), `ready`, `configure` (`mode`, `packSlug`, `turnTimerSec: 10 | 20 | 30 | null`), `uploadPack` (envelope stubbed for Phase 5), `start`, `action { turn, action }`, `advance` (host, ends `showdown`), `vote`, `rematch`, `leave`
    - Server messages: `welcome { playerId, rejoinToken }`, `snapshot { seq, view }`, `error { code, message }`
    - Export inferred TS types + `parseClientMessage(raw)` / `parseServerMessage(raw)` byte-size-checked helpers
    - Shared `ROOM_CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"`, `ROOM_CODE_LENGTH = 5`, `generateRoomCode(getRandomValues)` (unbiased `byte & 31`), `generateToken()` (LAN HTTP-safe `crypto.getRandomValues` hex, zero `crypto.randomUUID`).
11. `src/protocol/__tests__/messages.test.ts` — Tests every client and server union member, invalid payloads, > 64 KB rejection, room code alphabet/length/unbiased generation, and `rejoinToken` format.
    - Verify: run `messages.test.ts`.
    - Commit: `Add zod room protocol and LAN-safe token helpers`

### Stage 3: Shared Host Controller, Client Transport, and Local Adapter
12. `src/adapters/host/roomHost.ts` — Shared hosting logic used by `adapters/local`, `adapters/node`, and pass-and-play (so adapters stay thin): alarm scheduling from `alarmAt` via injected clock/timer callbacks, deck sampling via `sampleEntityDeck` using an injected pack loader, `connectionId` tracking (replacing old socket ID on rejoin so stale close is ignored), and client-message validation + `roomReduce` dispatch + outbound delivery.
13. `src/adapters/host/__tests__/roomHost.test.ts` — Unit tests with fake clock/timers verifying alarm rescheduling, deck sampling on `start`/`rematch`, `connectionId` replacement ignoring stale disconnect, message routing, and `deleteRoom` teardown.
    - Verify: run `roomHost.test.ts`.
    - Commit: `Add shared RoomHost controller and tests`
14. `src/adapters/transport.ts` — Shared client `RoomTransport` interface (`connect`, `send`, `disconnect`, `onMessage`, `onStatus`), `RoomConnectionStatus` (`connecting | waking | connected | reconnecting | closed`), and `rejoinToken` storage helper (uses `sessionStorage` under local transport, `localStorage` under network transport, wrapped in `try/catch`).
15. `src/adapters/local/localAdapter.ts` — Thin BroadcastChannel wrapper over `RoomHost` for same-browser multi-tab testing:
    - Host tab instantiates `RoomHost` with browser timers, `loadEntityPack`, and `localStorage` room state persistence.
    - Client tabs send protocol messages over `BroadcastChannel("blind-deck-room:" + code)` and receive per-player `snapshot` / `welcome` / `error`.
    - Uses `sessionStorage` for `rejoinToken` so two browser tabs behave as two distinct players.
16. `src/adapters/local/__tests__/localAdapter.test.ts` — Tests two simulated endpoints over an injected mock BroadcastChannel verifying join, welcome token, ready, start, synchronized collecting -> reveal, disconnect/rejoin, and room deletion alarm.
    - Verify: run `localAdapter.test.ts`.
    - Commit: `Add transport interface and BroadcastChannel local adapter`

### Stage 4: Node Adapter (LAN + Render Production Server)
15. `package.json` & `package-lock.json` — Install registry-verified `ws` and `@types/ws`. Add `"room-server": "node adapters/node/server.ts"` script.
16. `adapters/node/rateLimit.ts` — Pure sliding-window rate limiter (10 messages per 1,000 ms per connection; separate lightweight cap for `POST /api/rooms`).
17. `adapters/node/__tests__/rateLimit.test.ts` — Tests burst allow (10), 11th reject, window recovery, and independent client keys.
    - Verify: run `rateLimit.test.ts`.
    - Commit: `Add WebSocket rate limiter and tests`
18. `adapters/node/packStore.ts` — Server-side loader for `public/packs/index.json` and `public/packs/<slug>.json`, validated with `PackIndexSchema` / `EntityPoolPackSchema` (exact same zod schemas as client).
19. `adapters/node/roomManager.ts` — Thin registry of active rooms (`MAX_ACTIVE_ROOMS = 200`), delegating alarms, deck sampling, and message routing to shared `RoomHost`; handles room code collision checks, authenticated `playerId`/`connectionId` binding per socket session (never trusting `playerId` from client payload), and replacement socket cleanup.
20. `adapters/node/__tests__/roomManager.test.ts` — Integration test with fake timers verifying create room, 200-room cap rejection, empty-room deadline from creation, join 3 players, locked-phone disconnect/reconnect restoring seat (ignoring stale socket close), host migration after 60 s, timeout `autoAction`, voting, rematch, and 10 min empty-room cleanup.
    - Verify: run `roomManager.test.ts`.
    - Commit: `Add Node RoomManager and lifecycle integration tests`
21. `adapters/node/server.ts` — HTTP + `ws` server:
    - Reads `PORT` (default `8787`), `HOST` (default `0.0.0.0` for LAN phone testing), `ALLOWED_ORIGINS` (comma-separated CORS + WS `Origin` allowlist), `NODE_ENV`, and `TRUST_PROXY` (`"1"` behind Render's proxy).
    - In production (`NODE_ENV === "production"`), **fail closed** at startup if `ALLOWED_ORIGINS` is unset/empty.
    - Check the `Origin` header on every WebSocket upgrade against `ALLOWED_ORIGINS` (reject missing/disallowed origin with HTTP `403` before upgrade).
    - Resolve client IP for rate limiting: when `TRUST_PROXY=1`, read `CF-Connecting-IP` (injected by Render's Cloudflare edge, immune to client `X-Forwarded-For` leftmost spoofing), else fall back to the rightmost untrusted `X-Forwarded-For` hop / `req.socket.remoteAddress`; when `TRUST_PROXY` is unset, always use `req.socket.remoteAddress`. (Re-verify exact header chain on live Render in Phase 7.)
    - `GET /health` -> `200 { ok: true }` (also satisfies Render health checks / waking-server ping).
    - `POST /api/rooms` -> creates a unique 5-char room code with `emptyDeleteAt` set immediately, enforces 200 active-room cap and IP rate limit, returns `201 { code }`. (Justified because `RoomCore` is pure and has no cross-room registry; HTTP creation prevents race/collision spam before opening a WS.)
    - WebSocket upgrade on `/ws?code=<CODE>`, `maxPayload: 65_536`, 10 msg/s IP+connection rate limit, 10 s ping/pong heartbeat to detect locked phones dropping silently.
    - Graceful `SIGINT`/`SIGTERM` shutdown clearing timers and sockets.
22. `adapters/node/__tests__/server.test.ts` — Real ephemeral-port (`port: 0`) HTTP + `ws` smoke test: `/health`, `POST /api/rooms`, 200-room cap, CORS + WS `Origin` check (including fail-closed when `ALLOWED_ORIGINS` unset in production), proxy IP resolution (`TRUST_PROXY`), 3 clients finishing a full Keep/Cut room game, 1 client disconnecting & rejoining with `rejoinToken` (ignoring stale socket close), oversized payload (> 64 KB) rejected, and rate-limit error triggered on message flood.
    - Verify: run `server.test.ts` + `tsc -p tsconfig.server.json --noEmit`.
    - Commit: `Add Node ws room server and end-to-end tests`

### Stage 5: Client WebSocket Transport, Rejoin, Lobby, and Synchronized Reveals
23. `src/adapters/wsClient.ts` — WebSocket client implementing `RoomTransport`:
    - Reads `VITE_ROOM_SERVER_URL` (derives `https://`/`http://` for `/health` + `POST /api/rooms` and `wss://`/`ws://` for `/ws`).
    - Pings `/health` before connecting and emits `"waking"` status if slow (> 1,500 ms) so free Render cold starts show `"Waking server"`.
    - Auto-reconnects on socket drop, `visibilitychange` (screen unlock), and `online` events with exponential backoff, automatically resending `join { rejoinToken }`.
24. `src/adapters/__tests__/wsClient.test.ts` — Unit test with mock WebSocket and timers verifying URL derivation, `"waking"` status, auto-reconnect on `visibilitychange`, and automatic `rejoinToken` resend.
    - Verify: run `wsClient.test.ts`.
    - Commit: `Add WebSocket room client with reconnect and wake state`
25. `src/lib/roomConfig.ts` — Central feature flag helper: `getRoomServerUrl()` (reads `import.meta.env.VITE_ROOM_SERVER_URL`), `areRoomsEnabled()`, `isLocalRoomTransportAllowed()`.
26. `src/lib/router.ts` (targeted edit) & `src/lib/__tests__/router.test.ts` (targeted edit) — Extend routes for `/room/:code` (uppercased 5-char code validation), `/daily`, and `/pass-and-play`. Keep existing `/` and `/play/keep-cut` behavior identical.
    - Verify: run `router.test.ts`.
    - Commit: `Add room feature flag and Phase 2 routes`
27. `src/store/roomStore.ts` — Zustand store driving active room connection (works with `wsClient`, `localAdapter`, or in-memory pass-and-play), storing `seq` (dropping out-of-order snapshots), `view`, `playerId`, `status`, `error`, `createRoom()`, `joinRoom()`, and action dispatchers.
    - Commit: `Add Zustand room session store`
28. `src/components/RoomLobby.tsx` — Invite code + selectable invite link field (plain HTTP LAN clipboard fallback!), pack/mode/turn-timer selector (host only: 10, 20, 30, off), player list (up to 8, ready state, host badge, disconnected indicator), spectator list (up to 12), Ready toggle, and Start button (enabled at >= 2 players).
29. `src/components/RoomGame.tsx` — No-scroll `360x640` synchronized game screen:
    - `countdown` overlay (3, 2, 1, GO)
    - `collecting`: card flip, `CUT` / `KEEP` thumb-reach buttons (or forced banner auto-locked state), countdown timer (`font-tabular`), HUD showing who has locked in (never what they chose)
    - `reveal` (3 s): synchronized flip showing every player's Keep/Cut choice on the current card + live match percentage + `aria-live` reveal announcement + 120 ms stagger
30. `src/components/RoomShowdown.tsx` — All players' 5 kept / 5 missed cards + cumulative match %, then voting UI (3+ voters: vote for any other player, no self-vote; 2 players & 0 spectators: automatic Deck Rating comparison labelled "Deck's opinion, not fact").
31. `src/components/RoomResults.tsx` — Winner(s) / tie banner, vote tally or Deck Rating breakdown (with taste-pack opinion label), revealed `seed` + shareable link + Canvas 2D share card, Rematch (host) / Leave Room.
32. `src/components/RoomView.tsx` — Connects `roomStore` to `RoomLobby`, `RoomGame`, `RoomShowdown`, `RoomResults`, handles name entry / rejoin banner / `"Waking server"` / `"Reconnecting..."` / room-deleted / rooms-disabled states.
    - Verify: `npm run typecheck` and `npm run build` pass.
    - Commit: `Add room lobby, synchronized reveals, voting, and rejoin UI`

**STOP CHECKPOINT — 3-Phone LAN Test (Before Stage 6):**
- Run `npm run room-server` and the Vite dev server on one PC with `VITE_ROOM_SERVER_URL=ws://<LAN-IP>:8787`.
- Verify 3 real phones on the same Wi-Fi finish a full Keep/Cut room game, including locking one phone for 10 s (inside grace) and locking one phone for **60 s** (past grace, accounting for disconnect detection latency) and unlocking to confirm seat and choices restore.
- Only begin Stage 6 (Pass-and-Play and Daily Deck) after the 3-phone LAN check passes.

### Stage 6: Pass-and-Play and Daily Deck
33. `src/lib/daily.ts` — Pure Daily Deck helpers:
    - `DAILY_TIMEZONE = "Asia/Kolkata"`
    - `getDailyDateString(now: Date): string` using `Intl.DateTimeFormat("en-CA", { timeZone: DAILY_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(...)` -> `YYYY-MM-DD`
    - `selectDailyPack(packs, dateString)` (sorts curated `entity_pool` packs by `id` ascending, deterministic UTC epoch day modulo)
    - `formatDailyResultText(dateString, sequence)` -> `Daily YYYY-MM-DD  K K C ...` (two spaces, letters only, zero emojis)
    - Versioned `localStorage` persistence (`blind-deck:daily:v1`, wrapped in `try/catch`) saving `{ date, packId, packVersion, choices, completed }` after **every single pick** so refreshing resumes the same round and an in-progress round keeps its start date past midnight.
34. `src/lib/__tests__/daily.test.ts` — Tests `Asia/Kolkata` boundary rollover (e.g. `18:29:59Z` vs `18:30:00Z`), deterministic pack rotation independent of input order, mid-round persistence/resume keeping start date past midnight, exact letter-only output format with zero emojis, and `localStorage` fallback when storage throws.
    - Verify: run `daily.test.ts`.
    - Commit: `Add Daily Deck date, rotation, and formatter helpers`
35. `src/components/PassAndPlayView.tsx` — Single-phone pass-and-play wrapping the shared `RoomHost` in memory (2-4 local players — capped at 4, unique 1-16 char names, turn timer off, `"Pass to <name>"` privacy cover screen before each secret choice, skips the handoff cover screen for forced moves, same 3 s synchronized reveal, voting or 2-player Deck Rating, results).
36. `src/components/DailyDeckView.tsx` — Loads today's (or in-progress saved round's start date) `Asia/Kolkata` Keep/Cut deck, saves every pick to `localStorage`, resumes seamlessly after refresh (even past midnight), and locks into the saved result & share card once finished (letters-only copy + Canvas PNG).
37. `src/components/HomeView.tsx` (targeted edit) & `src/App.tsx` (targeted edit) — Wire `/daily`, `/pass-and-play`, and `/room/:code`. Render room creation/join controls ONLY when `areRoomsEnabled()` (`VITE_ROOM_SERVER_URL` is non-empty) or local dev transport flag is active in `DEV`. Also add "Create Room" / "Play Together" link from `KeepCutResults` only when `areRoomsEnabled()`.
    - Verify: run `npm run test:coverage`, `npm run typecheck`, `tsc -p tsconfig.server.json --noEmit`, `npm run build` (both with `VITE_ROOM_SERVER_URL` unset and set!).
    - Commit: `Add pass-and-play, Daily Deck, and env-gated room entry points`

### Note on Vite Env Typing
- If `src/vite-env.d.ts` is needed to type `ImportMetaEnv.VITE_ROOM_SERVER_URL` under strict TS, add it alongside step 25 (`roomConfig.ts`).

## Phase 2 Gate Verification Checklist

| Gate requirement | Automated proof | Manual proof (required before Phase 3) |
|---|---|---|
| `RoomCore` >= 90% line coverage | `npm run test:coverage` with Vitest `lines: 90` threshold on `src/room-core/**` | - |
| Reconnect, timeout, host migration, stale action, duplicate vote, self vote | `roomCore.test.ts`, `roomManager.test.ts`, `server.test.ts` | - |
| No seed / future item / secret choice / `tier` / `sabotage` / token leaks | `view.test.ts` serialized check across every room phase | - |
| Protocol caps (64 KB, 10 msg/s) & LAN-safe IDs/tokens | `messages.test.ts`, `rateLimit.test.ts`, `server.test.ts` | - |
| Room entry points hidden when `VITE_ROOM_SERVER_URL` is unset | Build with env unset + manual check of `/` and `/room/AB234` | Verify live build hides rooms until Phase 7 (no `vercel --prod` in Phase 2) |
| 3 phones on one Wi-Fi finish a game | `server.test.ts` (3 real WS clients on ephemeral port) | Run `npm run room-server` on PC, open `http://<LAN-IP>:5173` on 3 phones (with `VITE_ROOM_SERVER_URL=ws://<LAN-IP>:8787`), finish a full Keep/Cut room game |
| Locking one phone mid-game and returning restores the seat | `wsClient.test.ts` (`visibilitychange` reconnect) + `server.test.ts` disconnect/rejoin (stale `connectionId` ignored) | Lock 1 phone mid-round for 10 s (inside grace) and once for **60 s** (past grace, accounting for disconnect detection time), unlock and confirm seat & choices restore |
| Pass-and-play works on one phone | `roomCore.test.ts` shared lockstep | Play 3-player pass-and-play confirming `"Pass to <name>"` cover prevents peeking |
| Daily Deck uses `Asia/Kolkata` and letters-only share text | `daily.test.ts` | Open `/daily`, complete round, copy text, verify `Daily YYYY-MM-DD  K ...` |
| No `vercel --prod` run during Phase 2 | Verified by git/command history | Stop at Phase 2 gate report |

## Spec Resolutions (Approved + Amended)

1. **Deck Rating formula for 2-player Keep/Cut rooms (sections 7.4 vs 6.2 vs 4):** *Approved.* Reuse `sum of effectiveTier` (`sabotage ? 0 : tier`) over each player's 5 kept items (ties share the win), labelled explicitly as "Deck's opinion, not fact", revealed only at `results`.

2. **Showdown phase transition and voting timer (sections 7.1 vs 7.4):** *Amended.* `countdown` lasts `3 s`; `reveal` lasts `3 s`. `showdown` ends when the host sends a new `advance` protocol message, or after `60 s`. `voting` lasts `30 s` (advances immediately once all eligible voters vote; unvoted voters abstain) and keeps all active players' builds visible.

3. **Live match percentage formula (section 6.2):** *Approved.* On completed rounds only, count matching Keep/Cut choices against other active players (excluding spectators, self, and players who left mid-game), shown starting on `reveal` (never during `collecting`), plus cumulative % at `showdown`/`results`.

4. **Missing `configure` payload, `POST /api/rooms`, and `uploadPack` stub (sections 7.3 & 7.5):** *Approved.* Create rooms via HTTP `POST /api/rooms` (justified because `RoomCore` is pure with no cross-room registry; HTTP creation lets the server collision-check codes, set `emptyDeleteAt` immediately, cap active rooms at `200`, and IP-rate-limit before any WebSocket upgrades). Type `configure` as `{ mode?: "keep_cut"; packSlug?: string; turnTimerSec?: 10 | 20 | 30 | null }`. Preserve stored seat `name` on valid `rejoinToken`. Keep `uploadPack` stubbed returning `{ code: "NOT_AVAILABLE" }` until Phase 5.

5. **Disconnect grace expiry mid-turn and empty-seated pause (section 7.3):** *Amended.* When `now >= graceUntil`, mark `autoPlay = true` and immediately apply seeded `autoAction` if unlocked in `collecting` (advancing to `reveal` if everyone is now locked). On later turns while disconnected, auto-lock immediately at `collecting` start. Reconnecting clears `graceUntil` and `autoPlay`. **Pause rule:** if zero seated active players are connected during an active game, pause the game (no turn timers, grace expiry, or auto-actions; only `emptyDeleteAt` runs).

6. **Host explicit `leave` vs silent disconnect (section 7.3):** *Approved.* Migrate immediately on explicit host `leave`; wait `60 s` on silent disconnect. Choose longest-present connected player by `(joinedAt, orderSeq)` ascending. Never migrate to a disconnected player.

7. **Spectator promotion on `rematch` (section 7.3):** *Approved.* Promote waiting spectators FIFO (`orderSeq`) into open player seats up to 8 total players, all starting with `ready: false`.

8. **All-forced final card in rooms (sections 6.2 & 7.2):** *Approved.* Still run the `3 s` `reveal` phase with forced banner visible before moving to `showdown`.

9. **Local adapter vs `VITE_ROOM_SERVER_URL` gating (section 7.6 & Phase 2 rule 4):** *Approved.* Production builds show room entry points strictly when `VITE_ROOM_SERVER_URL` is non-empty. `adapters/local` runs only in `import.meta.env.DEV` with `?transport=local` (or `VITE_ROOM_TRANSPORT=local`).

10. **Daily Deck rotation order and mid-round persistence (section 8):** *Amended.* Sort curated `entity_pool` packs by `id` ascending and rotate by `Math.floor(Date.UTC(y, m - 1, d) / 86_400_000) % eligiblePacks.length`. Persist `date`, `packId`, `packVersion`, `choices`, and `completed` in `localStorage` (`blind-deck:daily:v1`, wrapped in `try/catch`) after **every pick** so refreshing resumes the same round. An in-progress round keeps its start date past midnight. Share text uses `Daily YYYY-MM-DD  K K ...` (exact double space, letters only, zero emojis).

11. **Room `rejoinToken` and LAN plain HTTP (sections 7.3 & 7.6):** *Approved.* Generate `rejoinToken` with Node `crypto.randomBytes(16).toString("hex")` on `adapters/node` and `crypto.getRandomValues` on `adapters/local`. Use selectable text input fallbacks for copying room invite links.

12. **`view()` secrecy boundaries (sections 3.1 & 7.5):** *Approved.* Keep `seed` hidden until `results`, and keep `tier`/`sabotage` hidden during `collecting` and `reveal`, revealing `tier`/`sabotage` only at `showdown` and `results`.

### Additional Approved Architectural Decisions (A-J)

- **A.** Set `emptyDeleteAt = now + 600_000` at room creation. Cap active rooms at `200`.
- **B.** Disconnect events carry `connectionId`. A new connection with the same `rejoinToken` replaces the stored `connectionId`, and the old socket's close event is ignored.
- **C.** Validate the `Origin` header on WebSocket upgrades. In production (`NODE_ENV === "production"`), fail closed if `ALLOWED_ORIGINS` is unset.
- **D.** Rate-limit by client IP behind Render's proxy when `TRUST_PROXY=1`. Render's edge chain (Cloudflare -> Render LB -> container) appends to `X-Forwarded-For`, so a malicious client can spoof the leftmost `X-Forwarded-For` entry if read blindly; prefer `CF-Connecting-IP` (set by Cloudflare/Render edge and immune to client `XFF` tampering), falling back to the rightmost untrusted hop or `socket.remoteAddress`, and verify the exact header chain on live Render in Phase 7.
- **E.** Explicit player `leave` mid-game removes that player from auto-play, voting, and results.
- **F.** Shared hosting logic (`src/adapters/host/roomHost.ts`: alarms, deck sampling, message routing, `connectionId` guard) is reused by `adapters/local`, `adapters/node`, and pass-and-play so adapters stay thin.
- **G.** Pass-and-play is capped at 4 players, runs `RoomCore` in memory via `RoomHost` (not direct engines — updated in `docs/SPEC.md` section 3), and skips the `"Pass to <name>"` handoff cover screen for forced moves.
- **H.** Stage 0 proves plain `node` can import `src/engine/*` and `src/schemas/*`, and includes `tsc -p tsconfig.server.json --noEmit` inside `npm run typecheck`.
- **I.** Manual locked-phone test uses `60 s` for the past-grace case (disconnect detection takes time).
- **J.** Stop after Stage 5 for the 3-phone LAN test, before building pass-and-play and Daily Deck (Stage 6).
