# Outside Code Audit Snapshot

Snapshot commit: `a553e90` (`WIP: snapshot for audit`)
Date: `2027-01-01`
Source of truth: `docs/SPEC.md`
Node version: `24.x` (pinned in `package.json`)

No fixes, refactors, feature additions, or deployments were made while preparing this snapshot.

## 1. Secret and Environment File Check

- Checked tracked files (`git ls-files`), staged diff (`git diff --cached`), and untracked files excluding `.gitignore` entries (`git ls-files --others --exclude-standard`) for `.env*`, `.pem`, `.key`, `secret`, `credential`, and `.vercel`.
- Result: none found. `.vercel` is ignored by `.gitignore` (commit `e48db2a`) and not tracked.
- Scanned source/script files for AWS (`AKIA...`), Google (`AIza...`), `sk-...`, `ghp_...`, `xoxb-...`, private key headers, `LLM_API_KEY=...`, and hardcoded `api_key`/`access_token`/`auth_token`/`client_secret`/`private_key` string literals.
- Result: none found.

## 2. `git log --oneline`

```text
a553e90 WIP: snapshot for audit
6381b77 Add solo, pass-and-play, and room Auction UI
8036274 Add outbid cue, auction seed routes, and share text formatter
a8e9180 Extend protocol and RoomHost for auction rooms
276ff1a Add auction mode support to RoomCore and views
0348485 Add seeded auction AI bidder and tests
4b4c47a Add pure auction engine and 10,000-game property tests
14c3de1 Add Phase 3 Blind Auction implementation plan
93ec0c4 Add pass-and-play, Daily Deck, and HomeView entry points
5060ae3 Add /daily and /pass-and-play routes
46e28bd Add Daily Deck date, rotation, and persistence helpers
b210ecc Add room lobby, synchronized reveals, voting, and rejoin UI
2a1791e Add room feature flag and /room/:code route
dee1f09 Add WebSocket room client with reconnect and wake state
0dacf11 Add Node ws room server and end-to-end tests
0bceb1c Add Node RoomManager and lifecycle integration tests
1a766e1 Add ws dependency, rate limiter, and tests
afeb881 Guard roomHost async pack races and enforce 90% coverage
e047a69 Add transport interface and BroadcastChannel local adapter
2d21f85 Add shared RoomHost controller and tests
5b67f95 Add zod room protocol and LAN-safe token helpers
e4af468 Persist finished results on RoomState and expand fast-check coverage
6b1f775 Add missing RoomCore edge-case and fast-check property tests
18a532d Add pure RoomCore reducer and comprehensive tests
97cb347 Add leak-proof RoomView projection and tests
d5e862e Add room rating and match percentage helpers
d6adec2 Add RoomCore state, event, and view types
533dc31 Add RoomCore coverage threshold, server tsconfig, and typecheck
10dfe35 Finalize Phase 2 plan and update SPEC for rooms
e48db2a Ignore .vercel directory
74f5edc Add backlog with deferred visual revamp note
32229e6 Decide Vercel+Render hosting, bump updated packs, pin Node 24.x
14f86d4 Add Keep/Cut solo UI and app shell
d736ec5 Add Zustand game session store
7828ff0 Add minimal History API router and tests
210aeb7 Add sound cues and Canvas 2D share card formatter
fa5df34 Add zod-validated pack loader and tests
4d7a82c Add seed link utilities and tests
86abe8e Add three curated Phase 1 packs and index
4c25176 Add pack validator script and tests
83e10fc Add two-bucket engine and exhaustive tests
c71222a Add entity deck sampler and statistical tests
47bb3b4 Add seeded PRNG and golden determinism tests
b4bdc77 Add engine contract and two-bucket types
ebb2290 Add pack zod schemas and tests
3932e48 Set up Vite, TypeScript strict, Tailwind, and Vitest
863cdb9 Initialize repository with docs and gitignore
```

## 3. Raw Command Outputs at Snapshot `a553e90`

ANSI color escape codes are stripped for readability; text and line breaks are verbatim.

### 3.1 `npm run test:coverage` (Exit Code: 1)

Because `localAdapter.test.ts` failed, Vitest did not emit the v8 coverage summary table for `a553e90`. Coverage percentages at `a553e90` are **not verified** (last green full coverage run was at `6381b77`; see section 4/5 notes).

```text
> party-game-hub@0.1.0 test:coverage
> vitest run --coverage


 RUN  v5.1.2 C:/dev/party-game
      Coverage enabled with v8

 ✓ src/room-core/__tests__/phase4Room.test.ts (6 tests) 49ms
 ✓ src/engine/__tests__/budget.test.ts (3 tests) 196ms
 ✓ src/engine/__tests__/rng.test.ts (8 tests) 367ms
   ✓ rng determinism (5)
     ✓ keeps all generated numbers within [0, 1) 328ms
 ✓ src/engine/__tests__/twoBucket.test.ts (6 tests) 357ms
   ✓ twoBucketEngine exhaustive paths (1)
     ✓ completes all 252 distinct 5-keep / 5-cut paths with exact outcomes and forced banners 347ms
stdout | src/room-core/__tests__/roomCore.test.ts > RoomCore fast-check invariants > never throws, never leaks seed or secret choices early, and always keeps a deadline on active unpaused phases
fast-check lobby-start phase reach (out of 300): {"collecting":0,"showdown":0,"voting":0,"results":0}

 ✓ src/schemas/__tests__/pack.test.ts (13 tests) 59ms
 ✓ src/engine/__tests__/cappedPlacement.test.ts (3 tests) 623ms
   ✓ cappedPlacementEngine (3)
     ✓ never exceeds slot capacities across random games in all modes 613ms
 ✓ src/adapters/__tests__/wsClient.test.ts (2 tests) 69ms
 ✓ src/lib/__tests__/seed.test.ts (4 tests) 72ms
 ✓ src/engine/__tests__/sampler.test.ts (17 tests) 726ms
   ✓ sampleEntityDeck late-trap distribution (1)
     ✓ places table traps in the last 40% at rate 0.70 +/- 0.03 over 5,000 seeds 580ms
 ✓ scripts/__tests__/validate-packs.test.ts (6 tests) 177ms
 ❯ src/adapters/local/__tests__/localAdapter.test.ts (1 test | 1 failed) 94ms
   ❯ localAdapter (1)
     × runs join, welcome, ready, start, synchronized collecting -> reveal, disconnect/rejoin, and empty-room delete 90ms
 ✓ adapters/node/__tests__/roomManager.test.ts (2 tests) 49ms
 ✓ src/lib/__tests__/daily.test.ts (4 tests) 177ms
 ✓ src/room-core/__tests__/view.test.ts (4 tests) 23ms
 ✓ adapters/node/__tests__/server.test.ts (4 tests) 330ms
 ✓ src/engine/__tests__/briefcase.test.ts (4 tests) 15ms
 ✓ src/room-core/__tests__/auctionRoom.test.ts (3 tests) 31ms
 ✓ src/lib/__tests__/packs.test.ts (4 tests) 45ms
 ✓ src/lib/__tests__/auctionShareCard.test.ts (1 test) 9ms
 ✓ src/engine/__tests__/auctionAi.test.ts (4 tests) 27ms
 ✓ src/lib/__tests__/shareCard.test.ts (2 tests) 9ms
 ✓ src/room-core/__tests__/rating.test.ts (4 tests) 8ms
 ✓ src/protocol/__tests__/messages.test.ts (6 tests) 49ms
 ✓ src/adapters/host/__tests__/roomHost.test.ts (7 tests) 63ms
 ✓ src/lib/__tests__/modes.test.ts (2 tests) 6ms
 ✓ adapters/node/__tests__/rateLimit.test.ts (1 test) 5ms
 ✓ src/lib/__tests__/modeShareCard.test.ts (1 test) 4ms
 ✓ src/lib/__tests__/router.test.ts (6 tests) 7ms
 ✓ src/engine/__tests__/auction.test.ts (5 tests) 6497ms
   ✓ auctionEngine 10,000-game property test (1)
     ✓ ends every game with full rosters, non-negative wallets, budget >= emptySlots at every step, and spend <= 20 6477ms
stdout | src/room-core/__tests__/roomCore.test.ts > RoomCore fast-check invariants > reaches collecting, showdown, voting, and results frequently when starting from a started game
fast-check started-game phase reach (out of 300): {"collecting":300,"showdown":228,"voting":180,"results":247}

 ✓ src/room-core/__tests__/roomCore.test.ts (20 tests) 10184ms
   ✓ RoomCore fast-check invariants (2)
     ✓ never throws, never leaks seed or secret choices early, and always keeps a deadline on active unpaused phases 422ms
     ✓ reaches collecting, showdown, voting, and results frequently when starting from a started game 9677ms
node.exe : 
At line:1 char:1
+ & "C:\Program Files\nodejs/node.exe" "C:\Program Files\nodejs/node_mo ...
+ ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: (:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/adapters/local/__tests__/localAdapter.test.ts > localAdapter > runs 
join, welcome, ready, start, synchronized collecting -> reveal, disconnect/rejoin, and empty-room delete
AssertionError: expected 'lobby' to be 'countdown' // Object.is equality

Expected: "countdown"
Received: "lobby"

 ❯ src/adapters/local/__tests__/localAdapter.test.ts:162:42
    160|     await flushMicrotasks();
    161|
    162|     expect(server.host.getState().phase).toBe("countdown");
       |                                          ^
    163|
    164|     clock.advanceTo(1_000 + ROOM_COUNTDOWN_MS);

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯


 Test Files  1 failed | 29 passed (30)
      Tests  1 failed | 152 passed (153)
   Start at  19:21:30
   Duration  11.41s (tests 63%, import 24%, transform 7%, worker 6%)

EXIT_CODE=1
```

### 3.2 `npm run typecheck` (Exit Code: 2)

```text
> party-game-hub@0.1.0 typecheck
> tsc -b --noEmit && tsc -p tsconfig.server.json --noEmit

src/App.tsx(288,63): error TS2339: Property 'pathname' does not exist on type '{ name: "mode"; mode: Phase4RouteMode; params: ModeUrlParams; } | { name: "not_found"; pathname: string; }'.
  Property 'pathname' does not exist on type '{ name: "mode"; mode: Phase4RouteMode; params: ModeUrlParams; }'.
EXIT_CODE=2
```

### 3.3 `npm run build` (Exit Code: 2)

```text
> party-game-hub@0.1.0 build
> npm run validate:packs && tsc -b && vite build


> party-game-hub@0.1.0 validate:packs
> node scripts/validate-packs.ts

Validated 12 pack(s) in C:\dev\party-game\public\packs.
src/App.tsx(288,63): error TS2339: Property 'pathname' does not exist on type '{ name: "mode"; mode: Phase4RouteMode; params: ModeUrlParams; } | { name: "not_found"; pathname: string; }'.
  Property 'pathname' does not exist on type '{ name: "mode"; mode: Phase4RouteMode; params: ModeUrlParams; }'.
EXIT_CODE=2
```

## 4. Phase and Stage Status

### Phase 1: Vertical Slice (Keep 5 / Cut 5 Solo) — Done

- Setup, Vite/TS strict/Tailwind/Vitest, `vercel.json`, Node `24.x` pin: `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.app.json`, `vercel.json`.
- Schemas & validator: `src/schemas/pack.ts`, `src/schemas/__tests__/pack.test.ts`, `scripts/validate-packs.ts`, `scripts/__tests__/validate-packs.test.ts`.
- Core engine & RNG/sampler: `src/engine/types.ts`, `src/engine/rng.ts`, `src/engine/__tests__/rng.test.ts`, `src/engine/sampler.ts`, `src/engine/__tests__/sampler.test.ts`, `src/engine/twoBucket.ts`, `src/engine/__tests__/twoBucket.test.ts`.
- Curated Phase 1 packs: `public/packs/ipl-legends.json` (v2), `public/packs/anime-fighters.json` (v1), `public/packs/fast-food.json` (v2), `public/packs/index.json`.
- Client utilities & store: `src/lib/seed.ts`, `src/lib/__tests__/seed.test.ts`, `src/lib/packs.ts`, `src/lib/__tests__/packs.test.ts`, `src/lib/sound.ts`, `src/lib/shareCard.ts`, `src/lib/__tests__/shareCard.test.ts`, `src/lib/router.ts`, `src/lib/__tests__/router.test.ts`, `src/store/gameStore.ts`.
- Solo UI: `src/components/MonogramCard.tsx`, `src/components/SoundToggle.tsx`, `src/components/ShareCardModal.tsx`, `src/components/HomeView.tsx`, `src/components/KeepCutGame.tsx`, `src/components/KeepCutResults.tsx`, `src/App.tsx`, `src/main.tsx`.

### Phase 2: Rooms, Pass-and-Play, and Daily Deck — Done (with partial manual gate verification)

- Stage 0 (config & server tsconfig): `vite.config.ts`, `tsconfig.server.json`, `package.json` — Done.
- Stage 1 (RoomCore): `src/room-core/types.ts`, `src/room-core/rating.ts`, `src/room-core/view.ts`, `src/room-core/roomCore.ts`, `src/room-core/__tests__/rating.test.ts`, `src/room-core/__tests__/view.test.ts`, `src/room-core/__tests__/roomCore.test.ts` — Done.
- Stage 2 (protocol): `src/protocol/messages.ts`, `src/protocol/__tests__/messages.test.ts` — Done.
- Stage 3 (shared RoomHost & local adapter): `src/adapters/host/roomHost.ts`, `src/adapters/host/__tests__/roomHost.test.ts`, `src/adapters/transport.ts`, `src/adapters/local/localAdapter.ts`, `src/adapters/local/__tests__/localAdapter.test.ts` — Done at `93ec0c4`; `localAdapter.test.ts` regressed in Phase 4 WIP (`a553e90`).
- Stage 4 (Node ws adapter & client transport): `adapters/node/rateLimit.ts`, `adapters/node/packStore.ts`, `adapters/node/roomManager.ts`, `adapters/node/server.ts`, `adapters/node/__tests__/rateLimit.test.ts`, `adapters/node/__tests__/roomManager.test.ts`, `adapters/node/__tests__/server.test.ts`, `src/adapters/wsClient.ts`, `src/adapters/__tests__/wsClient.test.ts` — Done.
- Stage 5 (room UI & feature flag): `src/vite-env.d.ts`, `src/lib/roomConfig.ts`, `src/store/roomStore.ts`, `src/components/RoomLobby.tsx`, `src/components/RoomGame.tsx`, `src/components/RoomShowdown.tsx`, `src/components/RoomResults.tsx`, `src/components/RoomView.tsx`, `src/components/HomeView.tsx`, `src/App.tsx` — Done.
- Pass-and-Play & Daily Deck: `src/lib/daily.ts`, `src/lib/__tests__/daily.test.ts`, `src/components/PassAndPlayView.tsx`, `src/components/DailyDeckView.tsx` — Done.

### Phase 3: Blind $20 Auction — Done (manual 20-game gate not verified)

- Stage 1 (auction engine & AI): `src/engine/types.ts`, `src/engine/auction.ts`, `src/engine/__tests__/auction.test.ts`, `src/engine/auctionAi.ts`, `src/engine/__tests__/auctionAi.test.ts` — Done.
- Stage 2 (RoomCore, protocol, RoomHost): `src/room-core/types.ts`, `src/room-core/view.ts`, `src/room-core/roomCore.ts`, `src/room-core/__tests__/auctionRoom.test.ts`, `src/protocol/messages.ts`, `src/protocol/__tests__/messages.test.ts`, `src/adapters/host/roomHost.ts`, `src/adapters/host/__tests__/roomHost.test.ts` — Done.
- Stage 3 (audio, routes, share card, solo/pass-and-play/room UI): `src/lib/sound.ts`, `src/lib/seed.ts`, `src/lib/router.ts`, `src/lib/__tests__/router.test.ts`, `src/lib/auctionShareCard.ts`, `src/lib/__tests__/auctionShareCard.test.ts`, `src/components/AuctionShareCardModal.tsx`, `src/components/AuctionSoloView.tsx`, `src/components/AuctionPassAndPlay.tsx`, `src/components/RoomAuctionGame.tsx`, `src/components/RoomLobby.tsx`, `src/components/RoomShowdown.tsx`, `src/components/RoomResults.tsx`, `src/components/RoomView.tsx`, `src/components/PassAndPlayView.tsx`, `src/components/HomeView.tsx`, `src/App.tsx`, `src/store/roomStore.ts` — Done (committed at `6381b77`).

### Phase 4: Remaining Modes and Packs — Partial (WIP snapshot `a553e90`)

- Plan: `docs/PHASE4_PLAN.md` — Written.
- Stage 1 (blueprint samplers & engines):
  - `src/engine/types.ts` — Done (`ATTACK_DEFEND_CONFIG`, Placement/Briefcase/Budget types).
  - `src/engine/sampler.ts` & `src/engine/__tests__/sampler.test.ts` — Done (`sampleBudgetDeck`, `sampleBriefcaseDeck`).
  - `src/engine/cappedPlacement.ts` & `src/engine/__tests__/cappedPlacement.test.ts` — Done.
  - `src/engine/briefcase.ts` & `src/engine/__tests__/briefcase.test.ts` — Done (85.04% line coverage in isolated Stage 1 run; `src/engine/**` aggregate was 92.57%).
  - `src/engine/budget.ts` & `src/engine/__tests__/budget.test.ts` — Done.
- Stage 2 (validator & 9 curated packs):
  - `scripts/validate-packs.ts` & `scripts/__tests__/validate-packs.test.ts` — Done (requires `powerScore` on objective `slot_blueprint` options).
  - `public/packs/superheroes.json`, `public/packs/football-legends.json`, `public/packs/movies.json`, `public/packs/dream-milkshake.json`, `public/packs/animals.json`, `public/packs/build-gta-vii.json`, `public/packs/build-superhero-movie.json`, `public/packs/build-dream-life.json`, `public/packs/defeat-the-avengers.json`, `public/packs/index.json` — Done (`validate:packs` passed all 12 packs).
- Stage 3 (mode registry, loaders, RoomCore, protocol, adapters):
  - `src/lib/modes.ts` & `src/lib/__tests__/modes.test.ts` — Done.
  - `src/lib/packs.ts` & `src/lib/__tests__/packs.test.ts` — Done (`loadBlueprintPack`, `loadAnyPack`).
  - `src/room-core/types.ts`, `src/room-core/rating.ts`, `src/room-core/view.ts`, `src/room-core/roomCore.ts`, `src/room-core/__tests__/phase4Room.test.ts` — Done (all tests pass; aggregate `src/room-core/**` coverage at `a553e90` is not verified due to `localAdapter.test.ts` failure).
  - `src/protocol/messages.ts` & `src/protocol/__tests__/messages.test.ts` — Done.
  - `src/adapters/host/roomHost.ts` & `src/adapters/host/__tests__/roomHost.test.ts` — Done.
  - `adapters/node/packStore.ts`, `adapters/node/roomManager.ts`, `adapters/node/server.ts` — Done (unit/server tests pass; blueprint room E2E test not yet added).
  - `src/adapters/local/localAdapter.ts` — Partial / regressed (`localAdapter.test.ts` fails; see section 7).
- Stage 4 (routing, share cards, solo UI, room UI):
  - `src/lib/seed.ts`, `src/lib/router.ts` — Done (`parseModeUrl` / `buildModeUrl` and `/play/:slug` routes added; tests not yet extended for the 7 new slugs).
  - `src/lib/modeShareCard.ts`, `src/lib/__tests__/modeShareCard.test.ts`, `src/components/ModeShareCardModal.tsx` — Done.
  - `src/components/AttackDefendSoloView.tsx` — Done (not wired into `App.tsx`).
  - `src/components/PlacementSoloView.tsx` — Done (not wired into `App.tsx`).
  - `src/components/BriefcaseSoloView.tsx` — Not started.
  - `src/components/BudgetSoloView.tsx` — Not started.
  - `src/components/RoomPhase4Game.tsx` — Not started.
  - `src/components/RoomLobby.tsx` — Partial (only `isPackCompatibleWithMode` filter updated; mode selector for the 7 new modes, `tierDeckSize`, and `budgetLimit` UI not added).
  - `src/components/RoomShowdown.tsx`, `src/components/RoomResults.tsx`, `src/components/RoomView.tsx`, `src/store/roomStore.ts` — Not started for Phase 4 modes.
  - `src/components/HomeView.tsx`, `src/components/PassAndPlayView.tsx`, `src/App.tsx` — Not started for Phase 4 modes (`App.tsx` currently fails `tsc -b` on unhandled `route.name === "mode"`).

### Phase 5: Creative Mode (`/create`) — Not started
### Phase 6: AI Pack Generator — Not started
### Phase 7: Render Deployment and Final Wiring — Not started

## 5. Phase Gate Status

- **Phase 1 Gate**:
  - Schemas, RNG golden test, sampler 5.1 table & 5,000-seed late-trap test, exhaustive 252-path `twoBucket` test, pack validator: **proved by a test** (`pack.test.ts`, `rng.test.ts`, `sampler.test.ts`, `twoBucket.test.ts`, `validate-packs.test.ts`).
  - Playable on phone at 360 px, forced banner, Save PNG/Share, same seed link on two devices: **checked manually by user** (reported accepted in Phase 1).
  - Round completes in under 90 s: **not verified**.
  - 5-friend test target (3 of 5 asking for another round): **not verified** (user accepted UI and proceeded to Phase 2 without reporting tester tally).
- **Phase 2 Gate**:
  - RoomCore invariants, `fast-check` property tests (300 lobby-start + 300 started-game runs), leak prevention, reconnect/grace/migration/voting/rematch, protocol 64 KB/rate-limit, Node WS server Origin/cap/rate-limit, `RoomHost` async loadPack race tests: **proved by a test** (`roomCore.test.ts`, `view.test.ts`, `rating.test.ts`, `messages.test.ts`, `roomHost.test.ts`, `wsClient.test.ts`, `rateLimit.test.ts`, `roomManager.test.ts`, `server.test.ts`).
  - `localAdapter` test: **failing at `a553e90`** (previously proved by a test at `6381b77`).
  - 3 phones on Wi-Fi finish a game: **checked manually by user (partial)** — 2-phone game completed (`Deck Rating`), and 3-player room with 1 mid-game leave completed excluding the leaver (falling back to `Deck Rating`). 3-player full finish into live voting: **not verified**.
  - Locking one phone mid-game (short and 60 s past-grace) and returning restores seat: **not verified** (user chose to proceed).
  - Coverage `>= 90%` across `src/engine/**`, `src/room-core/**`, `src/adapters/host/**`: **not verified at `a553e90`** (coverage table skipped because `localAdapter.test.ts` failed). Last green full run at `6381b77` reported `src/engine/**` 95.44%, `src/room-core/**` 90.47%, `src/adapters/host/**` 95.37%.
- **Phase 3 Gate**:
  - 10,000-game `fast-check` Auction property test, AI determinism & zero-future-visibility, RoomCore auction tests, sealed secrecy leak tests: **proved by a test** (`auction.test.ts`, `auctionAi.test.ts`, `auctionRoom.test.ts`, `auctionShareCard.test.ts`).
  - 20 manual Auction games with no stuck state: **not verified**.
- **Phase 4 Gate**:
  - `cappedPlacement` 500-run capacity property test, `briefcase` leak & swap tests, `budget` 500-run reserve property & leak tests, validator across all 12 packs: **proved by a test** (`cappedPlacement.test.ts`, `briefcase.test.ts`, `budget.test.ts`, `validate-packs.test.ts`, `phase4Room.test.ts`).
  - Every mode works solo and in a room: **not verified** (`App.tsx` does not wire Phase 4 routes, `BriefcaseSoloView`/`BudgetSoloView`/`RoomPhase4Game` are not started, `localAdapter.test.ts` fails, `typecheck`/`build` fail).
  - Human review of the 9 new Phase 4 packs (tiers, neutral subtitles, objective `powerScore` values): **not verified**.
- **Phase 5, 6, 7 Gates**: **not started**.

## 6. Differences from `docs/SPEC.md`

- **Hosting (resolved in SPEC)**: Option B (Vercel static app + Render `adapters/node`); Cloudflare adapter dropped. Room entry points are hidden in production unless `VITE_ROOM_SERVER_URL` is set (allowed in dev via `?transport=local` or `VITE_ROOM_TRANSPORT=local`).
- **Added beyond minimal SPEC text**:
  - Shared hosting module `src/adapters/host/roomHost.ts` used by local adapter, Node server, and Pass-and-Play (decision F).
  - `POST /api/rooms` endpoint on `adapters/node/server.ts` with 200 active-room cap and per-IP rate limiting; `TRUST_PROXY` uses `CF-Connecting-IP` or rightmost `X-Forwarded-For` hop (needs live Render header verification in Phase 7).
  - `advance` client message to end `showdown` (or 60 s auto-advance).
  - `disconnect` carries `connectionId`; stale socket closes after rejoin are ignored.
  - All-seated-disconnected pause state (`paused`, `pausedAt`) freezing turn/grace/migration timers while keeping empty-room delete active.
  - Results snapshot persisted on `RoomState.results` when entering `results` so a post-game leave does not mutate finished results.
  - `claimAutoFill` action in `auctionEngine` (explicit step-by-step auto-fill flip in solo/pass-and-play; auto-claimed into 3 s reveal in rooms).
  - `openAndLock` internal-only action in `briefcaseEngine` (used by `RoomCore` timeout when no case is open yet; rejected by client protocol).
  - `autoFolded: boolean` flag on `AuctionLastAward` for open-bid max-bid auto-folds.
  - Auction room timers always use 12 s / 7 s, ignoring `turnTimerSec`.
  - Pass-and-Play Auction implemented directly over `auctionEngine` (`AuctionPassAndPlay.tsx`) rather than through in-memory `RoomCore` (unlike Keep/Cut `PassAndPlayView.tsx`, which runs `RoomHost` in memory).
- **Skipped / not yet built**:
  - `BriefcaseSoloView.tsx`, `BudgetSoloView.tsx`, `RoomPhase4Game.tsx`, Phase 4 `RoomLobby`/`RoomShowdown`/`RoomResults`/`RoomView`/`HomeView`/`PassAndPlayView`/`App.tsx` wiring, and router tests for the 7 new Phase 4 slugs.
  - `RoomResults.tsx` reconstructed `AuctionSummary` for the room share card hardcodes `autoFill: false` per item because `RoomPlayerResult` does not store per-item `autoFill` flags.
  - Phase 5 (`/create`, `uploadPack`, `lz-string` — `lz-string` is not installed yet).
  - Phase 6 (`POST /api/generate-pack`, `.env.example`, `PackCache`).
  - Phase 7 (Render deployment config, README deploy guide, wiring live Vercel app to Render).
  - Live Wikipedia REST image lookup (explicitly deferred in SPEC section 9; monogram cards only).
  - Visual revamp (deferred in `docs/BACKLOG.md`).
- **Minor SPEC rule note**:
  - In `src/lib/modes.ts` vs `src/lib/router.ts`, Phase 4 solo routes are parsed as `route.name === "mode"` but `App.tsx` does not handle them yet.
  - `RoomLobby.tsx` auction seat picker replaces seat 0 with the clicked unseated player (`[activeSeats[1], p.id]`) rather than offering independent seat 1 / seat 2 toggles.
  - Vite chunk size warning (>500 kB JS bundle, last green build at `6381b77` was `613.72 kB` / `178.03 kB` gzip); code splitting not implemented.

## 7. Known Bugs, TODOs, Skipped Tests, and Changed Tests

### Known Bugs at `a553e90`

1. **`src/adapters/local/__tests__/localAdapter.test.ts:162` fails** (`expected 'lobby' to be 'countdown'`). Root cause: `src/adapters/local/localAdapter.ts` now passes `loadAnyPack: options.loadAnyPack ?? loadAnyPack`, and `src/adapters/host/roomHost.ts` prefers `deps.loadAnyPack ?? deps.loadPack`. When the test supplies a mock `options.loadPack` without `options.loadAnyPack`, `localAdapter` falls through to the real fetch-based `loadAnyPack`, which fails in Node.
2. **`src/App.tsx:288` fails TypeScript (`tsc -b`)** (`TS2339: Property 'pathname' does not exist on type '{ name: "mode"; ... } | { name: "not_found"; pathname: string }'`). Root cause: `src/lib/router.ts` added the `"mode"` route variant and `src/App.tsx` has not been updated to handle it.
3. **`src/components/RoomGame.tsx:227` truncates player names** via `p.name.slice(0, 6)` (user observed `Spartan` rendered as `Sparta` on phone).
4. **Forced auto-lock banner UX**: `RoomGame.tsx` shows the forced banner without explaining which bucket is full (e.g., `KEEP 5/5 full`).
5. **Unchecked `roomCore.test.ts` lobby-start reach**: `fast-check lobby-start phase reach (out of 300)` printed `{"collecting":0,"showdown":0,"voting":0,"results":0}` at `a553e90` (second generator `started-game` covered `{"collecting":300,"showdown":228,"voting":180,"results":247}`).
6. **Non-verified Phase 4 room test gaps**: `tier_list_classic` and `top_10` have engine tests but no dedicated room integration test in `phase4Room.test.ts`; `briefcase` / `budget` have no `adapters/node/server.test.ts` E2E test yet.
7. **Uncertain Phase 4 pack data**: none reviewed by a human yet (see subjective tierings in `superheroes.json`, `football-legends.json`, `movies.json`, `dream-milkshake.json`, `animals.json`, and `powerScore` balance in `defeat-the-avengers.json`).

### TODOs and Skipped Tests

- Grep across `src/`, `adapters/`, and `scripts/` for `TODO`, `FIXME`, `HACK`, `XXX`, `.skip(`, `.only(`, and `it.todo`: **0 matches**.

### Tests Changed to Make Them Pass (from project history)

- `src/schemas/__tests__/pack.test.ts` (Phase 1): missing-cost test initially left option index 5 with `cost: 3`; updated index 5 too so the test actually lacked cost 3.
- `src/room-core/__tests__/roomCore.test.ts` (Phase 2):
  - Initial test assumed `collecting` on forced turns 5..9; updated to assert immediate `reveal` on all-forced turns.
  - Mixed-choices test clock advance fixed from `+ROOM_REVEAL_MS` to `+3 + ROOM_REVEAL_MS` to account for 3 ms spent on player actions.
  - Started-game `fast-check` test timeout raised to `30_000` ms after timing out at 5,000 ms.
- `src/protocol/__tests__/messages.test.ts` (Phase 2): exact 64 KB payload test padding adjusted from `- 30` to `- 31` bytes to hit exactly `65_536` UTF-8 bytes.
- `adapters/node/__tests__/rateLimit.test.ts` (Phase 2): sliding window assertion updated at `t = 1101` because cutoff `101` expired two timestamps (`100` and `101`), opening two slots.
- `src/room-core/__tests__/phase4Room.test.ts` (Phase 4 WIP): set `turnTimerSec: null` in the briefcase disconnect-grace test to prevent the 20 s turn timer from expiring before the 30 s disconnect grace timer inside the same alarm tick.
- `src/lib/__tests__/packs.test.ts` / `src/schemas/__tests__/pack.test.ts` (Phase 1): added inline comments to `!` non-null assertions (no assertion weakened).
- `src/room-core/__tests__/auctionRoom.test.ts` (Phase 3): narrowed `(v.phase === "collecting" || v.phase === "reveal") && v.auction !== undefined` for strict TS.
- `src/engine/__tests__/sampler.test.ts` (Phase 1/hosting update): added `@ts-expect-error` compile-time test for misspelled mode slug (`"keep-cut"`).

## 8. Deployments

- **Vercel (static app)**: User ran `npx vercel login` and `npx vercel --prod` locally after Phase 1 commit `32229e6` (`Decide Vercel+Render hosting, bump updated packs, pin Node 24.x`).
  - Production URL: **not verified** (not recorded in repo or conversation transcript).
  - Exact deployed commit hash: **not verified** (assumed `32229e6`, last commit before user ran deploy; Phases 2, 3, and 4 have not been deployed by the agent).
- **Render (room server and API)**: **none** (not set up or deployed).

## 9. Dependencies and Environment Variables

### Dependencies (`package.json`)

Runtime (`dependencies`):
- `@fontsource/bricolage-grotesque`: `^6.0.3`
- `@fontsource/instrument-sans`: `^6.0.1`
- `@fontsource/jetbrains-mono`: `^6.0.2`
- `motion`: `^15.1.0`
- `react`: `^19.3.1`
- `react-dom`: `^19.3.1`
- `ws`: `^8.23.4` (added in Phase 2, commit `1a766e1`)
- `zod`: `^4.6.7`
- `zustand`: `^5.1.1`

Development (`devDependencies`):
- `@tailwindcss/vite`: `^4.3.5`
- `@types/node`: `^24.19.5`
- `@types/react`: `^19.3.4`
- `@types/react-dom`: `^19.3.0`
- `@types/ws`: `^8.18.2` (added in Phase 2, commit `1a766e1`)
- `@vitejs/plugin-react`: `^6.4.0`
- `@vitest/coverage-v8`: `^5.1.2`
- `fast-check`: `^5.0.1`
- `tailwindcss`: `^4.3.5`
- `typescript`: `^7.1.2`
- `vite`: `^8.4.6`
- `vitest`: `^5.1.2`

Not installed yet: `lz-string` (Phase 5).

### Environment Variables Referenced in Code

Client (`src/lib/roomConfig.ts`):
- `import.meta.env.VITE_ROOM_SERVER_URL` — Enables Private Rooms when set to a non-empty URL.
- `import.meta.env.VITE_ROOM_TRANSPORT` — In `import.meta.env.DEV` only, setting `"local"` enables the `BroadcastChannel` transport (also enabled via `?transport=local`).
- `import.meta.env.DEV` — Built-in Vite dev flag.

Server (`adapters/node/server.ts`):
- `NODE_ENV` — Defaults to `"development"`; `"production"` fails closed if `ALLOWED_ORIGINS` is unset.
- `ALLOWED_ORIGINS` — Comma-separated allowed CORS / WebSocket upgrade origins.
- `TRUST_PROXY` — Set to `"1"` to read `CF-Connecting-IP` or rightmost `X-Forwarded-For` entry.
- `PORT` — HTTP/WS listen port (default `8787`).
- `HOST` — Bind host (default `"0.0.0.0"`).

Not referenced in code yet: `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY` (Phase 6); no `.env.example` committed yet.
