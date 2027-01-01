# Outside Code Audit Report

Audit snapshot commit: `e0ef049` (`Add render.yaml, /health pre-warm, lazy routes, and README deploy guide`)
Date: `2027-01-01`
Source of truth: `docs/SPEC.md`
Node version: `24.x` (pinned in `package.json`)
Prior audit snapshot in git history: `a553e90` / `c01b79b` (superseded by this report)

No fixes, refactors, feature additions, or deployments were made while preparing this audit. Because the working tree had zero uncommitted project changes (only the pre-existing untracked archive `party-game-audit.zip`, intentionally not committed), no extra `WIP: snapshot for audit` commit was created; `HEAD` is `e0ef049`.

## 1. Secret, `.env`, and `.gitignore` Check

- `.gitignore` ignores: `node_modules/`, `dist/`, `coverage/`, `*.tsbuildinfo`, `.env`, `.env.*` (with `!.env.example`), `*.log`, `npm-debug.log*`, OS/editor files, and `.vercel`.
- `git ls-files` and `git log --all --name-only` checked for `.env*`, `.pem`, `.key`, `.p12`, `.pfx`, `credentials`, `id_rsa`, `secret(s).*`:
  - Only `.env.example` (placeholder values only) appears in tracked files, git history, and on disk.
- All tracked files and the full `git log -p --all` diff history were scanned for Google AI (`AIza...`), OpenAI/Groq/OpenRouter (`sk-...`, `gsk_...`, `sk-or-v1-...`), GitHub (`ghp_...`, `github_pat_...`), AWS (`AKIA...`), private key blocks, Vercel/Render tokens (`vcp_...`, `rnd_...`), non-placeholder `*.upstash.io` URLs, and assigned secret literals (`LLM_API_KEY`, `UPSTASH_REDIS_REST_TOKEN`, `API_KEY`, `AUTH_TOKEN`, `SECRET`).
- Result: **0 hits** (`TOTAL_HITS 0`). No real `.env`, API key, or token was found.
- Remote status: `git remote -v` returned empty (no git remote configured yet).

## 2. `git log --oneline`

```text
e0ef049 Add render.yaml, /health pre-warm, lazy routes, and README deploy guide
9a6096a Add Upstash Redis REST store for persistent AI cache and daily caps
c1f323c Add Phase 7 deploy implementation plan
a310184 Add Phase 6 AI pack generator, server endpoints, and client UI
f2c0ada Add Phase 6 AI pack generator implementation plan
3c72584 Add /create builder, #pack= links, and room custom pack upload UI
783a3a2 Add lz-string, custom pack helpers, and RoomCore/RoomHost uploadPack support
f4667ba Add Phase 5 creative mode implementation plan
df51168 Complete Phase 4 Stage 4 UI, fix localAdapter mock fallback, and pass coverage
c01b79b Add outside code audit report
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

## 3. Command Outputs at `e0ef049`

ANSI color escape codes stripped for readability; text, metrics, and warnings are verbatim. No failures occurred in any of the three commands.

### 3.1 `npm run test:coverage` (Exit Code: 0)

```text
> party-game-hub@0.1.0 test:coverage
> vitest run --coverage


 RUN  v5.1.2 C:/dev/party-game
      Coverage enabled with v8

 ✓ src/engine/__tests__/budget.test.ts (3 tests) 171ms
 ✓ src/engine/__tests__/rng.test.ts (8 tests) 329ms
 ✓ src/engine/__tests__/twoBucket.test.ts (6 tests) 352ms
   ✓ twoBucketEngine exhaustive paths (1)
     ✓ completes all 252 distinct 5-keep / 5-cut paths with exact outcomes and forced banners 341ms
stdout | src/room-core/__tests__/roomCore.test.ts > RoomCore fast-check invariants > never throws, never leaks seed or secret choices early, and always keeps a deadline on active unpaused phases
fast-check lobby-start phase reach (out of 300): {"collecting":1,"showdown":0,"voting":0,"results":1}

 ✓ src/engine/__tests__/cappedPlacement.test.ts (3 tests) 668ms
   ✓ cappedPlacementEngine (3)
     ✓ never exceeds slot capacities across random games in all modes 659ms
 ✓ src/engine/__tests__/sampler.test.ts (17 tests) 754ms
   ✓ sampleEntityDeck late-trap distribution (1)
     ✓ places table traps in the last 40% at rate 0.70 +/- 0.03 over 5,000 seeds 571ms
 ✓ scripts/__tests__/validate-packs.test.ts (6 tests) 141ms
 ✓ src/lib/__tests__/customPacks.test.ts (4 tests) 134ms
 ✓ adapters/node/__tests__/upstashStore.test.ts (5 tests) 93ms
 ✓ src/adapters/__tests__/wsClient.test.ts (2 tests) 59ms
 ✓ src/protocol/__tests__/messages.test.ts (6 tests) 61ms
 ✓ src/lib/__tests__/seed.test.ts (4 tests) 74ms
 ✓ src/adapters/host/__tests__/roomHost.test.ts (8 tests) 126ms
 ✓ src/room-core/__tests__/phase4Room.test.ts (7 tests) 58ms
stdout | adapters/node/__tests__/server.test.ts > Node ws room server > serves POST /api/generate-pack (200, cache hit, 429, 403, 503) and /api/report-pack
{"event":"pack_reported","slug":"pizza-styles","count":1}

 ✓ src/lib/__tests__/daily.test.ts (4 tests) 92ms
 ✓ adapters/node/__tests__/server.test.ts (5 tests) 444ms
 ✓ src/room-core/__tests__/auctionRoom.test.ts (3 tests) 34ms
 ✓ src/engine/__tests__/auctionAi.test.ts (4 tests) 27ms
 ✓ adapters/node/__tests__/generatePack.test.ts (4 tests) 66ms
 ✓ src/room-core/__tests__/view.test.ts (4 tests) 24ms
 ✓ src/schemas/__tests__/pack.test.ts (13 tests) 61ms
 ✓ src/room-core/__tests__/customPackRoom.test.ts (1 test) 18ms
 ✓ src/engine/__tests__/briefcase.test.ts (4 tests) 16ms
 ✓ src/lib/__tests__/serverWarmup.test.ts (4 tests) 64ms
 ✓ adapters/node/__tests__/roomManager.test.ts (2 tests) 59ms
 ✓ src/adapters/local/__tests__/localAdapter.test.ts (1 test) 48ms
 ✓ src/lib/__tests__/packs.test.ts (4 tests) 47ms
 ✓ src/lib/__tests__/modes.test.ts (2 tests) 10ms
 ✓ src/room-core/__tests__/rating.test.ts (4 tests) 10ms
 ✓ adapters/node/__tests__/rateLimit.test.ts (1 test) 8ms
 ✓ src/lib/__tests__/modeShareCard.test.ts (1 test) 8ms
 ✓ src/lib/__tests__/shareCard.test.ts (2 tests) 9ms
 ✓ src/lib/__tests__/auctionShareCard.test.ts (1 test) 7ms
 ✓ src/lib/__tests__/router.test.ts (7 tests) 8ms
 ✓ src/lib/__tests__/aiPackClient.test.ts (1 test) 15ms
 ✓ src/engine/__tests__/auction.test.ts (5 tests) 7196ms
   ✓ auctionEngine 10,000-game property test (1)
     ✓ ends every game with full rosters, non-negative wallets, budget >= emptySlots at every step, and spend <= 20 7174ms
stdout | src/room-core/__tests__/roomCore.test.ts > RoomCore fast-check invariants > reaches collecting, showdown, voting, and results frequently when starting from a started game
fast-check started-game phase reach (out of 300): {"collecting":300,"showdown":217,"voting":180,"results":252}

 ✓ src/room-core/__tests__/roomCore.test.ts (20 tests) 10840ms
   ✓ RoomCore fast-check invariants (2)
     ✓ never throws, never leaks seed or secret choices early, and always keeps a deadline on active unpaused phases 425ms
     ✓ reaches collecting, showdown, voting, and results frequently when starting from a started game 10330ms

 Test Files  36 passed (36)
      Tests  176 passed (176)
   Start at  20:04:09
   Duration  11.85s (tests 61%, import 29%, worker 6%, transform 3%)

    Isolate  36 workers spawned · ~501ms startup each (spawn + environment, per file)
             at least ~701ms faster with isolate: false — reuses workers across files instead of one per file

 % Coverage report from v8
-------------------|---------|----------|---------|---------|-------------------
File               | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
-------------------|---------|----------|---------|---------|-------------------
All files          |   78.17 |    72.95 |   86.09 |   79.04 |
 adapters/host     |   90.51 |     83.9 |     100 |   90.43 |
  roomHost.ts      |   90.51 |     83.9 |     100 |   90.43 | ...37-438,462-463
 adapters/local    |   62.37 |    57.57 |   57.69 |   65.62 |
  localAdapter.ts  |   62.37 |    57.57 |   57.69 |   65.62 | ...43,254,270-276
 engine            |   89.35 |    80.15 |   99.25 |   93.22 |
  auction.ts       |   92.55 |     92.1 |     100 |   94.61 | ...08,325,337,405
  auctionAi.ts     |    92.1 |    88.46 |     100 |   94.44 | 51,78
  briefcase.ts     |   78.86 |    71.42 |   93.75 |   85.04 | ...56,195,244,282
  budget.ts        |   81.52 |    64.47 |     100 |   93.42 | ...00,111,122,170
  ...dPlacement.ts |   86.84 |    68.88 |     100 |   92.78 | ...56,189,226-227
  rng.ts           |     100 |      100 |     100 |     100 |
  sampler.ts       |   94.76 |     83.5 |     100 |   96.44 | ...22,423,427,447
  twoBucket.ts     |   91.13 |     84.5 |     100 |   91.13 | ...,61,72,163,218
 lib               |   43.33 |    49.45 |   62.76 |   42.61 |
  aiPackClient.ts  |   74.07 |    47.36 |     100 |   74.07 | ...,68,74,101,106
  ...nShareCard.ts |    12.5 |     7.89 |    37.5 |    12.5 | 60-278
  ...ackStorage.ts |       0 |        0 |       0 |       0 | 6-45
  customPacks.ts   |   90.72 |    81.35 |     100 |   91.48 | ...36,201,236,240
  daily.ts         |   79.71 |    68.57 |   88.23 |   78.12 | ...50-153,158,172
  modeShareCard.ts |   11.11 |    11.53 |      20 |   11.23 | 42,61-185
  modes.ts         |      90 |    83.33 |     100 |    87.5 | 145
  packs.ts         |   73.91 |    54.76 |     100 |   74.62 | ...04,116,124-144
  roomConfig.ts    |       0 |        0 |       0 |       0 | 3-23
  router.ts        |   81.25 |    84.37 |   66.66 |   81.25 | 93-101
  seed.ts          |   68.57 |    66.66 |      75 |   68.11 | 88-100,126-138
  serverWarmup.ts  |   93.93 |       84 |     100 |   93.54 | 57,67
  shareCard.ts     |     6.1 |        0 |   21.42 |    4.68 | 51-283
  sound.ts         |       0 |        0 |       0 |       0 | 5-91
 protocol          |   95.58 |       76 |     100 |   95.45 |
  messages.ts      |   95.58 |       76 |     100 |   95.45 | 237,246-247
 room-core         |   89.36 |    75.97 |   91.47 |   90.26 |
  rating.ts        |   94.11 |       80 |     100 |   96.82 | 34,56
  roomCore.ts      |   90.42 |     82.8 |     100 |   91.28 | ...1657,1680-1688
  view.ts          |   86.32 |    64.78 |   81.66 |   87.07 | ...1121,1162-1177
 schemas           |   98.36 |    96.42 |     100 |   98.36 |
  pack.ts          |   98.36 |    96.42 |     100 |   98.36 | 235
-------------------|---------|----------|---------|---------|-------------------
EXIT_CODE=0
```

### 3.2 `npm run typecheck` (Exit Code: 0)

```text
> party-game-hub@0.1.0 typecheck
> tsc -b --noEmit && tsc -p tsconfig.server.json --noEmit
EXIT_CODE=0
```

### 3.3 `npm run build` (Exit Code: 0)

```text
> party-game-hub@0.1.0 build
> npm run validate:packs && tsc -b && vite build


> party-game-hub@0.1.0 validate:packs
> node scripts/validate-packs.ts

Validated 12 pack(s) in C:\dev\party-game\public\packs.
vite v8.4.6 building client environment for production...
transforming...
✓ 632 modules transformed.
rendering chunks...
computing gzip size...
dist/index.html                                                         0.63 kB │ gzip:   0.39 kB
dist/assets/bricolage-grotesque-vietnamese-800-normal-BVBm66zJ.woff2    4.65 kB
dist/assets/bricolage-grotesque-vietnamese-700-normal-C2-NIIIF.woff2    4.70 kB
dist/assets/bricolage-grotesque-vietnamese-600-normal-DA1VyEHY.woff2    4.72 kB
dist/assets/jetbrains-mono-cyrillic-500-normal-BHwEGkpo.woff2           4.86 kB
dist/assets/jetbrains-mono-cyrillic-700-normal-hNmm4WS2.woff2           4.88 kB
dist/assets/instrument-sans-latin-ext-400-normal-7zwmq-gk.woff2         6.44 kB
dist/assets/instrument-sans-latin-ext-700-normal-DW1mtnRC.woff2         6.48 kB
dist/assets/instrument-sans-latin-ext-500-normal-9o6gTqXU.woff2         6.61 kB
dist/assets/instrument-sans-latin-ext-600-normal-BlNB8Z1T.woff2         6.62 kB
dist/assets/jetbrains-mono-latin-ext-700-normal-DNg7_dZg.woff2          7.01 kB
dist/assets/jetbrains-mono-latin-ext-500-normal-0h6RA9MT.woff2          7.06 kB
dist/assets/jetbrains-mono-extra-500-normal-BxHh4xVV.woff2              7.56 kB
dist/assets/jetbrains-mono-extra-700-normal-DGaxnYd_.woff2              7.62 kB
dist/assets/bricolage-grotesque-latin-ext-800-normal-C329WzNY.woff2     9.91 kB
dist/assets/bricolage-grotesque-latin-ext-700-normal-Cn12-4fq.woff2     9.98 kB
dist/assets/bricolage-grotesque-latin-ext-600-normal-CkXqa4ln.woff2    10.04 kB
dist/assets/instrument-sans-latin-400-normal-fF1nkbBN.woff2            16.15 kB
dist/assets/instrument-sans-latin-700-normal-ZGTArmZW.woff2            16.42 kB
dist/assets/instrument-sans-latin-500-normal-_R5RcWEg.woff2            16.56 kB
dist/assets/instrument-sans-latin-600-normal-CAH52eNe.woff2            16.70 kB
dist/assets/jetbrains-mono-latin-500-normal-CarSPyk1.woff2             20.98 kB
dist/assets/jetbrains-mono-latin-700-normal-BMn-oLe7.woff2             21.04 kB
dist/assets/bricolage-grotesque-latin-800-normal-B6GePfW_.woff2        23.93 kB
dist/assets/bricolage-grotesque-latin-600-normal-MyDVjTSI.woff2        24.46 kB
dist/assets/bricolage-grotesque-latin-700-normal-67zPFd5j.woff2        24.51 kB
dist/assets/index-BRMDCL7Q.css                                         83.14 kB │ gzip:  41.41 kB
dist/assets/customPackStorage-CIVdUzV5.js                               0.48 kB │ gzip:   0.28 kB
dist/assets/rolldown-runtime-Dl_DZoUm.js                                0.59 kB │ gzip:   0.35 kB
dist/assets/measure-BotYF3tc.js                                         2.71 kB │ gzip:   1.23 kB
dist/assets/DailyDeckView-hKpA-3A0.js                                   7.17 kB │ gzip:   2.71 kB
dist/assets/ModeShareCardModal-CcB0Awqm.js                              7.50 kB │ gzip:   2.84 kB
dist/assets/CustomPackSoloRunner-dbSLYQ8x.js                            8.46 kB │ gzip:   2.10 kB
dist/assets/AuctionShareCardModal-t4eBoxjf.js                           9.22 kB │ gzip:   3.33 kB
dist/assets/PlacementSoloView-Duf5JSU-.js                               9.50 kB │ gzip:   2.95 kB
dist/assets/BudgetSoloView-q8v_eJ10.js                                  9.75 kB │ gzip:   2.86 kB
dist/assets/AttackDefendSoloView-ROICM3zd.js                            9.89 kB │ gzip:   2.98 kB
dist/assets/RoomResults-BXVDLLRR.js                                    10.38 kB │ gzip:   3.06 kB
dist/assets/BriefcaseSoloView-CP3GsZhF.js                              11.34 kB │ gzip:   3.19 kB
dist/assets/drag-measure-ThPeYZOR.js                                   14.71 kB │ gzip:   5.17 kB
dist/assets/AuctionSoloView-CjZ5nGt1.js                                15.15 kB │ gzip:   4.22 kB
dist/assets/CreatePackView-D6ZZXvsi.js                                 21.80 kB │ gzip:   5.60 kB
dist/assets/PassAndPlayView-CheGU28-.js                                29.68 kB │ gzip:   6.30 kB
dist/assets/layout-fetched-C07R3c4n.js                                 37.07 kB │ gzip:  11.82 kB
dist/assets/RoomView-D_Qqen1a.js                                       53.62 kB │ gzip:  10.22 kB
dist/assets/index-Cr2P0ljI.js                                         564.61 kB │ gzip: 171.08 kB

[plugin builtin:vite-reporter]
(!) Some chunks are larger than 500 kB after minification. Consider:
- Using dynamic import() to code-split the application
- Use build.rolldownOptions.output.codeSplitting to improve chunking: https://rolldown.rs/reference/OutputOptions.codeSplitting
- Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
✓ built in 598ms
EXIT_CODE=0
```

## 4. Phase and Stage Status

### Phase 1: Vertical Slice (Keep 5 / Cut 5 Solo) — Done

- Setup, Vite/TS strict/Tailwind/Vitest, `vercel.json`, Node `24.x` pin: `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.app.json`, `tsconfig.json`, `vercel.json`, `index.html`, `src/index.css`.
- Schemas & validator: `src/schemas/pack.ts`, `src/schemas/__tests__/pack.test.ts`, `scripts/validate-packs.ts`, `scripts/__tests__/validate-packs.test.ts`.
- Engine & RNG/sampler: `src/engine/types.ts`, `src/engine/rng.ts`, `src/engine/__tests__/rng.test.ts`, `src/engine/sampler.ts`, `src/engine/__tests__/sampler.test.ts`, `src/engine/twoBucket.ts`, `src/engine/__tests__/twoBucket.test.ts`.
- Curated Phase 1 packs: `public/packs/ipl-legends.json` (v2), `public/packs/anime-fighters.json` (v1), `public/packs/fast-food.json` (v2), `public/packs/index.json`.
- Client utilities & store: `src/lib/seed.ts`, `src/lib/__tests__/seed.test.ts`, `src/lib/packs.ts`, `src/lib/__tests__/packs.test.ts`, `src/lib/sound.ts`, `src/lib/shareCard.ts`, `src/lib/__tests__/shareCard.test.ts`, `src/lib/router.ts`, `src/lib/__tests__/router.test.ts`, `src/store/gameStore.ts`.
- Solo UI: `src/components/MonogramCard.tsx`, `src/components/SoundToggle.tsx`, `src/components/ShareCardModal.tsx`, `src/components/HomeView.tsx`, `src/components/KeepCutGame.tsx`, `src/components/KeepCutResults.tsx`, `src/App.tsx`, `src/main.tsx`.

### Phase 2: Rooms, Pass-and-Play, and Daily Deck — Done

- Stage 0 (config & server tsconfig): `vite.config.ts`, `tsconfig.server.json`, `package.json`, `docs/PHASE2_PLAN.md` — Done.
- Stage 1 (RoomCore): `src/room-core/types.ts`, `src/room-core/rating.ts`, `src/room-core/view.ts`, `src/room-core/roomCore.ts`, `src/room-core/__tests__/rating.test.ts`, `src/room-core/__tests__/view.test.ts`, `src/room-core/__tests__/roomCore.test.ts` — Done.
- Stage 2 (protocol): `src/protocol/messages.ts`, `src/protocol/__tests__/messages.test.ts` — Done.
- Stage 3 (shared RoomHost & local adapter): `src/adapters/host/roomHost.ts`, `src/adapters/host/__tests__/roomHost.test.ts`, `src/adapters/transport.ts`, `src/adapters/local/localAdapter.ts`, `src/adapters/local/__tests__/localAdapter.test.ts` — Done (Phase 4 regression fixed in `df51168`).
- Stage 4 (Node ws adapter & client transport): `adapters/node/rateLimit.ts`, `adapters/node/packStore.ts`, `adapters/node/roomManager.ts`, `adapters/node/server.ts`, `adapters/node/__tests__/rateLimit.test.ts`, `adapters/node/__tests__/roomManager.test.ts`, `adapters/node/__tests__/server.test.ts`, `src/adapters/wsClient.ts`, `src/adapters/__tests__/wsClient.test.ts` — Done.
- Stage 5 (room UI & feature flag): `src/vite-env.d.ts`, `src/lib/roomConfig.ts`, `src/store/roomStore.ts`, `src/components/RoomLobby.tsx`, `src/components/RoomGame.tsx`, `src/components/RoomShowdown.tsx`, `src/components/RoomResults.tsx`, `src/components/RoomView.tsx`, `src/components/HomeView.tsx`, `src/App.tsx` — Done.
- Pass-and-Play & Daily Deck: `src/lib/daily.ts`, `src/lib/__tests__/daily.test.ts`, `src/components/PassAndPlayView.tsx`, `src/components/DailyDeckView.tsx` — Done.

### Phase 3: Blind $20 Auction — Done

- Plan: `docs/PHASE3_PLAN.md` — Done.
- Stage 1 (auction engine & AI): `src/engine/types.ts`, `src/engine/auction.ts`, `src/engine/__tests__/auction.test.ts`, `src/engine/auctionAi.ts`, `src/engine/__tests__/auctionAi.test.ts` — Done.
- Stage 2 (RoomCore, protocol, RoomHost): `src/room-core/types.ts`, `src/room-core/view.ts`, `src/room-core/roomCore.ts`, `src/room-core/__tests__/auctionRoom.test.ts`, `src/protocol/messages.ts`, `src/protocol/__tests__/messages.test.ts`, `src/adapters/host/roomHost.ts`, `src/adapters/host/__tests__/roomHost.test.ts` — Done.
- Stage 3 (audio, routes, share card, UI): `src/lib/sound.ts`, `src/lib/seed.ts`, `src/lib/router.ts`, `src/lib/__tests__/router.test.ts`, `src/lib/auctionShareCard.ts`, `src/lib/__tests__/auctionShareCard.test.ts`, `src/components/AuctionShareCardModal.tsx`, `src/components/AuctionSoloView.tsx`, `src/components/AuctionPassAndPlay.tsx`, `src/components/RoomAuctionGame.tsx`, `src/components/RoomLobby.tsx`, `src/components/RoomShowdown.tsx`, `src/components/RoomResults.tsx`, `src/components/RoomView.tsx`, `src/components/PassAndPlayView.tsx`, `src/components/HomeView.tsx`, `src/App.tsx`, `src/store/roomStore.ts` — Done.

### Phase 4: Remaining Modes and Packs — Done

- Plan: `docs/PHASE4_PLAN.md` — Done.
- Stage 1 (blueprint samplers & engines): `src/engine/types.ts`, `src/engine/sampler.ts`, `src/engine/__tests__/sampler.test.ts`, `src/engine/cappedPlacement.ts`, `src/engine/__tests__/cappedPlacement.test.ts`, `src/engine/briefcase.ts`, `src/engine/__tests__/briefcase.test.ts`, `src/engine/budget.ts`, `src/engine/__tests__/budget.test.ts` — Done.
- Stage 2 (validator & 9 curated packs): `scripts/validate-packs.ts`, `scripts/__tests__/validate-packs.test.ts`, `public/packs/superheroes.json`, `public/packs/football-legends.json`, `public/packs/movies.json`, `public/packs/dream-milkshake.json`, `public/packs/animals.json`, `public/packs/build-gta-vii.json`, `public/packs/build-superhero-movie.json`, `public/packs/build-dream-life.json`, `public/packs/defeat-the-avengers.json`, `public/packs/index.json` — Done.
- Stage 3 (mode registry, loaders, RoomCore, protocol, adapters): `src/lib/modes.ts`, `src/lib/__tests__/modes.test.ts`, `src/lib/packs.ts`, `src/lib/__tests__/packs.test.ts`, `src/room-core/types.ts`, `src/room-core/rating.ts`, `src/room-core/view.ts`, `src/room-core/roomCore.ts`, `src/room-core/__tests__/phase4Room.test.ts`, `src/protocol/messages.ts`, `src/adapters/host/roomHost.ts`, `adapters/node/packStore.ts`, `adapters/node/roomManager.ts`, `adapters/node/server.ts`, `src/adapters/local/localAdapter.ts` (fixed fallback bug in `df51168`) — Done.
- Stage 4 (routing, share cards, solo UI, room UI): `src/lib/seed.ts`, `src/lib/router.ts`, `src/lib/__tests__/router.test.ts`, `src/lib/modeShareCard.ts`, `src/lib/__tests__/modeShareCard.test.ts`, `src/components/ModeShareCardModal.tsx`, `src/components/AttackDefendSoloView.tsx`, `src/components/PlacementSoloView.tsx`, `src/components/BriefcaseSoloView.tsx`, `src/components/BudgetSoloView.tsx`, `src/components/RoomPhase4Game.tsx`, `src/components/RoomLobby.tsx`, `src/components/RoomShowdown.tsx`, `src/components/RoomResults.tsx`, `src/components/RoomView.tsx`, `src/components/HomeView.tsx`, `src/components/PassAndPlayView.tsx`, `src/App.tsx`, `src/store/roomStore.ts` — Done.

### Phase 5: Private Creative Mode (`/create`) — Done

- Plan: `docs/PHASE5_PLAN.md` — Done.
- Helpers & storage: `src/lib/customPacks.ts`, `src/lib/__tests__/customPacks.test.ts`, `src/lib/customPackStorage.ts` (`lz-string@1.5.0`, Node 24 CJS `.default` interop, 60 KB cap, decompression-bomb guard, >8,000-char URL warning) — Done.
- RoomCore & RoomHost upload/delete: `src/room-core/roomCore.ts`, `src/room-core/types.ts`, `src/room-core/__tests__/customPackRoom.test.ts`, `src/adapters/host/roomHost.ts`, `src/adapters/host/__tests__/roomHost.test.ts` — Done.
- UI & wiring: `src/components/CreatePackView.tsx`, `src/components/CustomPackSoloRunner.tsx`, `src/components/RoomLobby.tsx`, `src/components/HomeView.tsx`, `src/store/roomStore.ts`, `src/App.tsx` — Done.

### Phase 6: AI Pack Generator (`POST /api/generate-pack`) — Done

- Plan: `docs/PHASE6_PLAN.md` — Done.
- Env template & server modules: `.env.example`, `adapters/node/packCache.ts`, `adapters/node/aiValidator.ts`, `adapters/node/llmClient.ts`, `adapters/node/generatePack.ts`, `adapters/node/__tests__/generatePack.test.ts`, `adapters/node/server.ts`, `adapters/node/__tests__/server.test.ts` — Done.
- Client helper & UI: `src/lib/aiPackClient.ts`, `src/lib/__tests__/aiPackClient.test.ts`, `src/components/CreatePackView.tsx`, `src/components/CustomPackSoloRunner.tsx` — Done (note: `RoomLobby.tsx` does not display `"AI made"` yet; see section 6).

### Phase 7: Deploy (Vercel + Render + Free Persistent Store) — Partial (Stages 1 & 2 Done; Stages 3 & 4 Not Started)

- Plan: `docs/PHASE7_PLAN.md` — Done.
- Stage 1 (persistent free-tier Upstash Redis REST store): `.env.example`, `adapters/node/upstashStore.ts`, `adapters/node/__tests__/upstashStore.test.ts`, `adapters/node/server.ts`, `adapters/node/__tests__/server.test.ts` — Done (`9a6096a`).
- Stage 2 (Render Blueprint, `/health` pre-warm, lazy routes, README): `render.yaml`, `src/lib/serverWarmup.ts`, `src/lib/__tests__/serverWarmup.test.ts`, `src/App.tsx`, `src/components/HomeView.tsx`, `README.md` — Done (`e0ef049`).
- Stage 3 (push to GitHub, Upstash DB, Render web service deploy, Vercel `VITE_ROOM_SERVER_URL` wiring + redeploy): **Not started**.
- Stage 4 (live Render proxy IP header verification, two-network mobile-data room game, Upstash restart persistence check, Lighthouse mobile >= 85): **Not started**.

## 5. Phase Gate Status

- **Phase 1 Gate**:
  - Schemas, RNG golden test, sampler 5.1 table & 5,000-seed late-trap test, exhaustive 252-path `twoBucket` test, pack validator: **proved by a test**.
  - Playable on phone at 360 px, forced banner, Save PNG/Share, same seed link on two devices: **checked manually by user**.
  - Round completes in under 90 s: **not verified**.
  - 5-friend test target (3 of 5 asking for another round): **not verified**.
- **Phase 2 Gate**:
  - RoomCore invariants, `fast-check` property tests (300 lobby-start + 300 started-game runs), leak prevention, reconnect/grace/migration/voting/rematch, protocol 64 KB/rate-limit, `localAdapter`, `RoomHost` async loadPack race tests, Node WS server Origin/cap/rate-limit: **proved by a test**.
  - Coverage `>= 90%` lines on `src/engine/**` (`93.22%`), `src/room-core/**` (`90.26%`), `src/adapters/host/**` (`90.43%`): **proved by a test**.
  - 3 phones on Wi-Fi finish a game: **checked manually by user (partial)** — 2-phone game completed (`Deck Rating`), and 3-player game with 1 mid-game leave completed excluding the leaver. 3-player full finish into live voting: **not verified**.
  - Locking one phone mid-game (short and 60 s past-grace) and returning restores seat: **not verified**.
- **Phase 3 Gate**:
  - 10,000-game `fast-check` Auction property test, AI determinism & zero-future-visibility, RoomCore auction tests, sealed secrecy leak tests: **proved by a test**.
  - 20 manual Auction games with no stuck state: **not verified**.
- **Phase 4 Gate**:
  - `cappedPlacement` 500-run capacity property test, `briefcase` leak & swap tests, `budget` 500-run reserve property & leak tests, validator across all 12 packs, room integration tests, `localAdapter` fix: **proved by a test**.
  - Manual playthrough of every new mode solo and in a room: **not verified**.
  - Human review of the 9 new Phase 4 packs (tiers, neutral subtitles, objective `powerScore` values): **not verified**.
- **Phase 5 Gate**:
  - Export JSON -> import JSON -> `#pack=` share link -> `uploadPack` -> full room game -> empty-room deletion clears `customPack`: **proved by a test** (`roomHost.test.ts`, `customPacks.test.ts`, `customPackRoom.test.ts`).
  - Manual phone test of `/create` bulk paste & room upload: **not verified**.
- **Phase 6 Gate**:
  - 10 varied topics across `entity_pool` & `slot_blueprint`, retry-once recovery, `422` double failure, cache hit = 0 LLM calls, `regenerate` bypass, `5/IP/day` & global cap `429` (`"Try a ready-made pack"`), prompt-injection topic isolation, `503` unconfigured, `POST /api/report-pack`, client `aiPackClient` test: **proved by a test** (`generatePack.test.ts`, `server.test.ts`, `aiPackClient.test.ts`) using mocked LLM provider.
  - Live 10-topic test with a real free-tier `LLM_API_KEY`: **not verified**.
- **Phase 7 Gate**:
  - Upstash Redis REST adapter (TTL, schema validation on read, atomic Lua `EVAL`, fail-closed prod guard, `503 STORE_UNAVAILABLE`), `/health` `persistentStore` flag, `/health` pre-warm helper, lazy route splitting (initial chunk `761.93 kB` -> `564.61 kB`): **proved by a test** and `npm run build`.
  - Full room game over mobile data on two networks: **not verified**.
  - Render proxy IP header check (`CF-Connecting-IP` vs rightmost `X-Forwarded-For`): **not verified**.
  - Upstash persistence across Render restart: **not verified**.
  - Lighthouse mobile performance `>= 85`: **not verified**.

## 6. Differences from `docs/SPEC.md`

- **Hosting (decided in SPEC)**: Option B (Vercel static + Render `adapters/node`); Cloudflare dropped. Room and AI UI entry points are hidden in production unless `VITE_ROOM_SERVER_URL` is set (`?transport=local` / `VITE_ROOM_TRANSPORT=local` allowed in dev only).
- **Added beyond minimal SPEC text**:
  - Shared hosting module `src/adapters/host/roomHost.ts` used by local adapter, Node server, and Keep/Cut Pass-and-Play.
  - `POST /api/rooms` endpoint on `adapters/node/server.ts` with 200 active-room cap and per-IP rate limiting; `TRUST_PROXY=1` reads `CF-Connecting-IP` or rightmost `X-Forwarded-For` hop.
  - `POST /api/report-pack` lightweight non-PII in-memory report counter endpoint with rate limit (20/min).
  - `advance` client message to end `showdown` (or 60 s auto-advance).
  - `disconnect` carries `connectionId`; stale socket closes after rejoin are ignored.
  - All-seated-disconnected pause state (`paused`, `pausedAt`) freezing turn/grace/migration timers while keeping empty-room delete active.
  - Results snapshot persisted on `RoomState.results` when entering `results` so a post-game leave does not mutate finished results.
  - `claimAutoFill` action in `auctionEngine` (explicit flip in solo/pass-and-play; auto-claimed in rooms).
  - `openAndLock` internal-only action in `briefcaseEngine` (used by `RoomCore` timeout when no case is open; rejected by client protocol).
  - `autoFolded: boolean` flag on `AuctionLastAward`.
  - Auction room timers always use 12 s / 7 s, ignoring `turnTimerSec`.
  - Upstash Redis REST adapter (`adapters/node/upstashStore.ts`) using atomic Lua `EVAL`, 48 h counter TTL, 30-day pack cache TTL, and fail-closed production boot when `LLM_API_KEY` is set without Upstash credentials.
  - `GET /health` returns `{ ok: true, rooms, persistentStore }`.
  - `POST /api/generate-pack` catches store exceptions and returns HTTP `503` (`STORE_UNAVAILABLE`).
  - `render.yaml` Blueprint and `README.md` deploy guide.
  - `React.lazy` + `<Suspense>` route code splitting in `src/App.tsx`.
  - `src/lib/serverWarmup.ts` pre-warms `/health` on initial page load with non-blocking wake banner in `HomeView.tsx`.
- **Skipped / deferred / minor deviations**:
  - `RoomLobby.tsx` shows `"Private Custom Pack (Untrusted)"` for uploaded packs and does not display `"AI made"` because `view.config` only exposes `isCustomPack?: boolean`, not `source`.
  - In `CreatePackView.tsx`, editing fields after generating an AI pack does not auto-clear `aiPack` preview state (manual saves still validate and normalize to `private_custom`).
  - `PassAndPlayView` Auction (`AuctionPassAndPlay.tsx`) calls `auctionEngine` directly rather than running through in-memory `RoomHost`.
  - `RoomResults.tsx` reconstructed `AuctionSummary` for the room share card hardcodes `autoFill: false`.
  - `RoomLobby.tsx` auction seat picker replaces seat 0 with the clicked unseated player rather than independent seat 1 / seat 2 toggles.
  - `adapters/node/**` is in `vitest` `test.include` but NOT in `coverage.include`.
  - Live Wikipedia REST image lookup deferred (monogram cards only).
  - Visual revamp deferred in `docs/BACKLOG.md`.

## 7. Known Bugs, TODOs, Skipped Tests, and Changed Tests

### Known Bugs / Open Risks

1. **`src/components/RoomGame.tsx:227` truncates player names** via `p.name.slice(0, 6)` (user observed `Spartan` rendered as `Sparta`).
2. **Forced auto-lock banner UX**: `RoomGame.tsx` shows the forced banner without stating which bucket is full (e.g. `KEEP 5/5 full`).
3. **Initial JS chunk still >500 kB (`564.61 kB`, `171.08 kB` gzip)** because `src/store/roomStore.ts` statically imports `localAdapter` (which pulls `RoomHost`/`RoomCore`/engines into the entry chunk). Lighthouse mobile >= 85 is not yet verified.
4. **Phase 4 test coverage gaps**: `tier_list_classic` and `top_10` have engine tests but no dedicated room integration test in `phase4Room.test.ts`; `briefcase` / `budget` have no `adapters/node/server.test.ts` E2E test.
5. **Upstash Lua script / Render headers**: tested against mocked `fetch` only; live Upstash REST response format and Render `CF-Connecting-IP` / `X-Forwarded-For` headers are **not verified**.
6. **Report counts on `POST /api/report-pack`**: stored in process memory only (reset on Render restart).
7. **`fast-check` lobby-start generator reach**: printed `{"collecting":1,"showdown":0,"voting":0,"results":1}` out of 300 runs (covered instead by the second started-game generator: `{"collecting":300,"showdown":217,"voting":180,"results":252}`).
8. **Uncertain curated pack content**: 9 Phase 4 packs have not had human review.

### TODOs, Skipped Tests, Suppressions

- Repo-wide scan of tracked non-binary files (excluding `docs/AUDIT.md`) for `TODO`, `FIXME`, `HACK`, `XXX`, `.skip(`, `.only(`, `xit(`, `xdescribe(`, `dangerouslySetInnerHTML`, `: any`, `as any`, `@ts-ignore`, `@ts-expect-error`, `eslint-disable`:
  - **0** TODO/FIXME/HACK/XXX.
  - **0** skipped or `.only` tests.
  - **0** `dangerouslySetInnerHTML` in code (mentioned only as a rule in docs).
  - **0** TS `any` types (`AbortSignal.any` in `src/lib/serverWarmup.ts:47` is the standard Web API).
  - **1** intentional `@ts-expect-error` in `src/engine/__tests__/sampler.test.ts:186` (compile-time negative test for misspelled mode slug).

### Tests and Coverage Thresholds Changed

- Coverage thresholds in `vite.config.ts` were **never lowered**; history only added rules:
  - `3932e48`: added `src/engine/**` (`lines: 90`).
  - `533dc31`: added `src/room-core/**` (`lines: 90`).
  - `afeb881`: added `src/adapters/host/**` (`lines: 90`).
  - `1a766e1`: added `adapters/**/__tests__/**/*.test.ts` to `test.include`.
- Tests modified during development (none weakened to hide bugs):
  - `src/schemas/__tests__/pack.test.ts`: fixed missing-cost fixture (index 5 also had `cost: 3`).
  - `src/room-core/__tests__/roomCore.test.ts`: updated forced turns 5..9 to assert immediate `reveal`; mixed-choices clock `+3 + ROOM_REVEAL_MS`; started-game `fast-check` timeout raised to `30_000` ms.
  - `src/protocol/__tests__/messages.test.ts`: exact 64 KB padding adjusted from `- 30` to `- 31` bytes to hit exactly `65_536` UTF-8 bytes.
  - `adapters/node/__tests__/rateLimit.test.ts`: sliding window assertion at `t = 1101` corrected to match two expired timestamps (`100` and `101`).
  - `src/room-core/__tests__/phase4Room.test.ts`: set `turnTimerSec: null` in briefcase disconnect-grace test to isolate the 30 s grace timer from the 20 s turn timer.
  - `src/room-core/__tests__/auctionRoom.test.ts`: narrowed `(v.phase === "collecting" || v.phase === "reveal") && v.auction !== undefined` for strict TS.
  - `src/adapters/host/__tests__/roomHost.test.ts` (`783a3a2`): updated Phase 2 `uploadPack` stub assertion (`NOT_AVAILABLE`) to Phase 5 invalid-pack rejection (`INVALID_PACK`), and added full Phase 5 E2E test.
  - `src/lib/__tests__/router.test.ts` (`df51168`): added Phase 4 route parsing assertions.
  - `adapters/node/__tests__/server.test.ts` (`9a6096a`): updated `/health` expectation from `{ ok: true, rooms: 0 }` to `{ ok: true, rooms: 0, persistentStore: false }` and added `503 STORE_UNAVAILABLE` check.
  - `src/engine/__tests__/sampler.test.ts`: added `@ts-expect-error` compile-time negative test for misspelled mode slug.

## 8. Deployments

- **Vercel (static app)**: User ran `npx vercel login` and `npx vercel --prod` locally after Phase 1 commit `32229e6`.
  - Production URL: **not verified** (not recorded in repo or transcript).
  - Exact deployed commit hash: **not verified** (assumed `32229e6`; Phases 2–7 have not been deployed to Vercel).
- **Render (room server and API)**: **none** (not created or deployed; `git remote -v` is empty).
- **Upstash Redis**: **none** (not created or configured).

## 9. Dependencies and Environment Variables

### Dependencies (`package.json`)

Runtime (`dependencies`):
- `@fontsource/bricolage-grotesque`: `^6.0.3`
- `@fontsource/instrument-sans`: `^6.0.1`
- `@fontsource/jetbrains-mono`: `^6.0.2`
- `lz-string`: `^1.5.0` (added in Phase 5, commit `783a3a2`)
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

No new npm packages were added in Phases 6 or 7.

### Environment Variables (documented in `.env.example`)

Client (`src/lib/roomConfig.ts`):
- `VITE_ROOM_SERVER_URL` — Enables Private Rooms, AI pack UI, and `/health` pre-warm.
- `VITE_ROOM_TRANSPORT` — Dev-only `"local"` override for `BroadcastChannel` transport (`?transport=local` also works in dev).

Server (`adapters/node/server.ts`, `llmClient.ts`, `upstashStore.ts`):
- `NODE_ENV` — `"development"` default; `"production"` enforces `ALLOWED_ORIGINS` and persistent store when `LLM_API_KEY` is set.
- `PORT` — HTTP/WS listen port (default `8787`; injected by Render).
- `HOST` — Bind host (default `"0.0.0.0"`).
- `ALLOWED_ORIGINS` — Comma-separated exact allowed origins (no trailing slash).
- `TRUST_PROXY` — Set to `"1"` behind Render proxy.
- `LLM_PROVIDER` — `"gemini"` or `"openai_compatible"` (optional).
- `LLM_MODEL` — Free-tier model name (optional).
- `LLM_API_KEY` — Server-side free-tier API key (optional; `503` if unset).
- `LLM_BASE_URL` — Optional base URL for `openai_compatible` providers.
- `LLM_GLOBAL_DAILY_CAP` — Global daily cap (default `100`).
- `UPSTASH_REDIS_REST_URL` — Free-tier Upstash Redis REST URL (`https://` required in prod).
- `UPSTASH_REDIS_REST_TOKEN` — Upstash Redis REST bearer token.

## 10. PowerShell Commands to Run Locally

Install dependencies:

```powershell
cd C:\dev\party-game
npm install
```

Run solo app only (rooms and AI UI hidden unless `VITE_ROOM_SERVER_URL` is set):

```powershell
npm run dev
```

Run the room server and frontend together (for local browser or phones on LAN; replace `192.168.1.10` with your PC's Wi-Fi IPv4 address):

```powershell
# Terminal 1: room and API server
cd C:\dev\party-game
$env:NODE_ENV="development"
$env:ALLOWED_ORIGINS="http://localhost:5173,http://192.168.1.10:5173"
npm run room-server

# Terminal 2: Vite dev server pointed at the room server
cd C:\dev\party-game
$env:VITE_ROOM_SERVER_URL="http://192.168.1.10:8787"
npm run dev -- --host
```

Run verification suite:

```powershell
npm run typecheck
npm run test:coverage
npm run build
```
