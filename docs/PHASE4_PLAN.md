# Phase 4 Implementation Plan: Remaining Modes and Packs

Source of truth: `docs/SPEC.md` (sections 3.1, 3.2, 4, 5.1, 5.2, 6.2-6.5, 7, 8, 9, 12, and 14).
Hosting decision in effect: Option B (Vercel static app + Render `adapters/node`). All engines and `RoomCore` remain host-agnostic.

**Guardrails:**
- Do NOT run `npx vercel --prod` during Phase 4 without explicit user approval.
- Do NOT set up Render yet.
- Do NOT write Phase 4 code until this plan and its spec resolutions are approved.
- Create or edit one file at a time. Write each module's test right after the module, run it, and commit after each module passes.
- `src/engine/`, `src/room-core/`, and `src/protocol/` remain pure (no React, DOM, network, `Date.now`, `Math.random`, or `setTimeout`).
- `src/engine/**`, `src/room-core/**`, and `src/adapters/host/**` remain >= 90% line coverage.
- No emojis anywhere.

## Scope

In scope:
- Mode config `ATTACK_DEFEND_CONFIG` reusing `twoBucketEngine` (no new engine code) + survival estimate helper for objective packs
- Blueprint sampler functions in `src/engine/sampler.ts`: `sampleBudgetDeck` and `sampleBriefcaseDeck` (section 5.2)
- Three new pure engines:
  - `src/engine/cappedPlacement.ts` (`top_5`, `top_10`, `tier_list_classic`, `tier_list_capped` with sizes `12` and `15`, Chaos Score, `#1`/`S` trap badge)
  - `src/engine/briefcase.ts` (Pick A Case: 6 closed cases, 1 swap per round, open-then-lock timeout safety, staggered room reveal metadata)
  - `src/engine/budget.ts` (Budget Builder: default `$15`, `maxAffordable = wallet - levelsRemainingAfterThisOne`, `cost` visible during play, `powerScore` hidden until end, Cheapest picks & Value steal labels)
- Mode registry (`src/lib/modes.ts`) unifying `compatibleModes` keys, route slugs, labels, deck sizes, and engines across Hub, solo, pass-and-play, rooms, and future `/create`
- Blueprint loader (`loadBlueprintPack` / `loadAnyPack`) in `src/lib/packs.ts`
- `RoomCore`, `protocol`, and `RoomHost` support for `attack_defend`, `top_5`, `top_10`, `tier_list_classic`, `tier_list_capped`, `briefcase`, and `budget`, including 2-player Deck Rating fallbacks and 3+ player voting across every mode
- Seed URLs, share card formatters/modals (Canvas 2D PNG + plain text) for all new modes
- Solo UI (`/play/attack-defend`, `/play/top-5`, `/play/top-10`, `/play/tier-list-classic`, `/play/tier-list-capped`, `/play/briefcase`, `/play/budget`) and Room UI (lobby mode selector + pack filter + per-mode collecting/reveal/showdown/results screens)
- Remaining 9 curated packs in `public/packs/` (5 `entity_pool` + 4 `slot_blueprint`, incl. objective `defeat-the-avengers`) and updated `index.json`

Out of scope for Phase 4:
- `/create` private creative mode and `uploadPack` (Phase 5)
- AI pack generator (Phase 6)
- Render deployment (Phase 7)
- Visual revamp (`docs/BACKLOG.md`)
- Note: also flag any pack items we are unsure about for human review before final approval.

## File Creation Order and Commit Checkpoints

### Stage 1: Blueprint Sampling and Pure Engines
1. `src/engine/types.ts` (targeted edit) — Add `ATTACK_DEFEND_CONFIG`, `BudgetSlotSample`, `BriefcaseCase`, `BriefcaseRoundSample`, `Placement*`, `Briefcase*`, and `Budget*` types.
2. `src/engine/sampler.ts` & `src/engine/__tests__/sampler.test.ts` (targeted edits) — Add `sampleBudgetDeck(pack, seed)` (4 slots; if pack has 5, pick 4 via seeded shuffle preserving original slot order; 1 option per cost 1-5 ascending) and `sampleBriefcaseDeck(pack, seed)` (4-5 slots; 1 option per cost 1-5 plus 6th: sabotage if available, else second cost 2-4, else any remaining unused option, shuffled into cases 1-6). Test determinism, JSON-order independence, cost coverage, and 6th-case priority rules.
   - Commit: `Add blueprint deck samplers and tests`
3. `src/engine/cappedPlacement.ts` — Pure `cappedPlacementEngine` implementing `Engine`:
   - `TOP_5_CONFIG` (5 rank slots cap 1), `TOP_10_CONFIG` (10 rank slots cap 1), `TIER_CLASSIC_CONFIG` (S/A/B/C/D/F uncapped, size 12 or 15), `TIER_CAPPED_12_CONFIG` (`1,2,3,3,2,1`), `TIER_CAPPED_15_CONFIG` (`2,3,3,3,2,2`).
   - Action `{ type: "place", slotId }`. Rejects full/invalid slot or game-over.
   - `view()`: strips future items, `tier`, `sabotage`; marks `isFull` and `isOnlyRemainingSlot` (in solo, player still taps the last free slot).
   - `summary()`: ordered slots with revealed items, `chaosScore` (objective Top N only, `0` when no comparable pairs), `topTrapBadge` (true if any `sabotage` lands at `#1` or `S`).
4. `src/engine/__tests__/cappedPlacement.test.ts` — Property tests (`fast-check`) proving capacities are never exceeded, exact slot fills, Chaos Score math (incl. ties and 0-pair case), `#1`/`S` trap badge, and strict serialized `view()` leak test.
   - Commit: `Add pure cappedPlacement engine and tests`
5. `src/engine/briefcase.ts` — Pure `briefcaseEngine` implementing `Engine`:
   - Actions: `{ type: "open", caseIndex }`, `{ type: "lock" }`, `{ type: "swap", caseIndex }`.
   - At most 1 swap per round; swapping opens the new case and locks immediately.
   - `autoAction(state, playerId, rng)`: if a case is already open (before lock/swap), return `{ type: "lock" }`; else open a random case (second step locks it via room timeout helper or explicit `openAndLock` handling — see Resolution #3).
   - `view()`: unopened cases expose ONLY `{ caseNumber, status }`. Opened case reveals `{ id, name, subtitle?, tags }` (still hiding `cost`, `powerScore`, `sabotage` until `isOver === true` or round reveal metadata after lock).
   - `summary()`: locked pick per round, `originalCaseIndex`, `swappedCaseIndex`, `cost`, `powerScore` (objective only), `totalCost`, `totalPower` (objective only).
6. `src/engine/__tests__/briefcase.test.ts` — Tests one-swap cap, open-then-lock timeout safety, invalid action errors, strict serialized `view()` leak test verifying zero unopened option IDs/names/costs/`powerScore`/`sabotage` mid-game.
   - Commit: `Add pure briefcase engine and tests`
7. `src/engine/budget.ts` — Pure `budgetEngine` implementing `Engine`:
   - Config `{ budget: number, basis: PackBasis }` (validates `budget >= deck.length`, default `$15`).
   - `maxAffordable = wallet - (deck.length - currentIndex - 1)`.
   - Action `{ type: "buy", optionId }`. Rejects unaffordable or missing option.
   - `view()`: current level only; `cost` IS visible (prices are public), `powerScore` and `sabotage` are hidden; each option includes `affordable` and disabled label `"Keep $1 per level"`.
   - `autoAction()`: buys the `$1` option (always legal).
   - `summary()`: picks, `totalSpend`, `remainingBudget`, `cheapestPickIds` (`cost <= 2`), `valueStealIds` (objective only, `powerScore - cost >= 2`), `totalPower` (objective only).
8. `src/engine/__tests__/budget.test.ts` — Tests `maxAffordable` reserve invariant via `fast-check`, budget `<= config.budget`, `budget < slotCount` rejection, `Cheapest picks` & `Value steal` labels, and serialized `view()` leak test (cost visible, future levels/`powerScore`/`sabotage` hidden).
   - Verify: `npm run test:coverage` (`src/engine/**` >= 90%).
   - Commit: `Add pure budget engine and tests`

### Stage 2: Curated Phase 4 Packs and Validator Parity
9. `scripts/validate-packs.ts` & `scripts/__tests__/validate-packs.test.ts` (targeted edits) — Verify objective `slot_blueprint` packs provide `powerScore` on every option (Resolution #6).
10. Create the 5 remaining `entity_pool` curated packs (`basis: "taste"`, 36 items each, meeting `tier5 >= 6, tier4 >= 8, tier3 >= 8, tier2 >= 4, traps >= 4` excluding sabotage, neutral subtitles, comedic invented traps):
    - `public/packs/superheroes.json`
    - `public/packs/football-legends.json`
    - `public/packs/movies.json`
    - `public/packs/dream-milkshake.json`
    - `public/packs/animals.json`
11. Create the 4 `slot_blueprint` packs (4-5 slots each, 6-10 options per slot, every cost 1-5 represented):
    - `public/packs/build-gta-vii.json` (`taste`, `defaultBudget: 15`, 5 slots)
    - `public/packs/build-superhero-movie.json` (`taste`, `defaultBudget: 15`, 5 slots)
    - `public/packs/build-dream-life.json` (`taste`, `defaultBudget: 15`, 5 slots)
    - `public/packs/defeat-the-avengers.json` (`objective`, `defaultBudget: 15`, 5 slots, `powerScore` 1-5 on every option)
12. `public/packs/index.json` (targeted edit) — Register all 9 new packs matching exact metadata and counts.
    - Verify: `npm run validate:packs` and tests pass.
    - List any uncertain pack entries in the commit report for human review.
    - Commit: `Add Phase 4 curated entity and blueprint packs`

### Stage 3: Mode Registry, RoomCore, Protocol, and Host Support
13. `src/lib/modes.ts` & `src/lib/__tests__/modes.test.ts` — Single mode registry mapping route slugs (`/play/keep-cut`, `/play/attack-defend`, `/play/top-5`, `/play/top-10`, `/play/tier-list-classic`, `/play/tier-list-capped`, `/play/auction`, `/play/briefcase`, `/play/budget`) to `RoomMode`, `compatibleModes` key, `modeType`, display label, and default deck size.
14. `src/lib/packs.ts` & `src/lib/__tests__/packs.test.ts` (targeted edits) — Add `loadBlueprintPack(slug)` and `loadAnyPack(slug)` validated with zod and cached in memory.
15. `src/room-core/types.ts`, `src/room-core/rating.ts`, `src/room-core/view.ts`, `src/room-core/roomCore.ts` (targeted edits) — Extend `RoomMode` and `RoomState` to run all 9 modes:
    - `attack_defend`: reuses `twoBucketEngine` with `ATTACK_DEFEND_CONFIG` and `sampleEntityDeck(..., 10, "attack_defend", seed)`.
    - `top_5` / `top_10` / `tier_list_classic` / `tier_list_capped`: uses `cappedPlacementEngine` (per player); auto-locks forced last free slot in capped modes during `collecting`.
    - `briefcase`: uses `briefcaseEngine` (per player); stays in `collecting` until every active player locks (two-step open -> lock/swap); timeout locks already-opened case or opens+locks random case; `reveal` opens all 6 cases together distinguishing original vs swapped-in pick for 3 s.
    - `budget`: uses `budgetEngine` (per player); public `cost` visible, `powerScore` hidden until `showdown`/`results`; timeout buys `$1` option.
    - 2-player Deck Rating fallbacks per Resolution #1; 3+ voter voting across all modes.
16. `src/room-core/__tests__/phase4Room.test.ts` — Tests room play, forced auto-lock, timeout auto-action, briefcase two-step secrecy & staggered reveal, budget public-cost/hidden-power leak test, 2-player Deck Rating, 3-player voting, and rematch for every new mode.
    - Verify: `npm run test:coverage` (`src/room-core/**` >= 90%).
    - Commit: `Extend RoomCore for all Phase 4 modes`
17. `src/protocol/messages.ts`, `src/protocol/__tests__/messages.test.ts`, `src/adapters/host/roomHost.ts`, `src/adapters/host/__tests__/roomHost.test.ts` (targeted edits) — Extend zod schemas and `RoomHost` pack loading/sampling (`loadAnyPack` or optional `loadBlueprintPack`) for all 9 modes.
    - Verify: `npm run test:coverage` (`src/adapters/host/**` >= 90%) and `npm run typecheck`.
    - Commit: `Extend protocol and RoomHost for all Phase 4 modes`

### Stage 4: Routing, Share Cards, Solo UI, and Room UI
18. `src/lib/seed.ts`, `src/lib/router.ts` & tests (targeted edits) — Generalize seed URL builder/parser for all 9 kebab-case mode routes (`/play/attack-defend`, `/play/top-5`, `/play/top-10`, `/play/tier-list-classic`, `/play/tier-list-capped`, `/play/briefcase`, `/play/budget`, optional `?size=12|15` for Tier List and `?budget=` for Budget).
19. `src/lib/modeShareCard.ts` & `src/lib/__tests__/modeShareCard.test.ts` — Canvas 2D renderer and plain-text formatter for Attack/Defend, Top N / Tier List, Briefcase, and Budget (zero emojis, explicit taste-pack opinion disclaimers, `survival%` / `Chaos Score` / `Value steal` only when appropriate).
20. Solo UI views (each fits `360x640` with no scrolling during decisions, 48 px+ targets, keyboard playable, honours `prefers-reduced-motion`):
    - `src/components/AttackDefendSoloView.tsx` (reuses `twoBucketEngine` + `ATTACK_DEFEND_CONFIG`)
    - `src/components/PlacementSoloView.tsx` (`top_5`, `top_10`, `tier_list_classic`, `tier_list_capped` with size 12/15 toggle)
    - `src/components/BriefcaseSoloView.tsx` (6 closed cases, open -> LOCK / SWAP, staggered reveal after lock)
    - `src/components/BudgetSoloView.tsx` (4 levels, `$1-$5` options, `"Keep $1 per level"` disabled state, end card with Cheapest picks / Value steal)
21. Room UI support:
    - `src/components/RoomPhase4Game.tsx` (per-mode `collecting` & `reveal` for Placement, Briefcase, and Budget; `attack_defend` reuses `RoomGame.tsx` directly!)
    - `src/components/RoomLobby.tsx`, `src/components/RoomShowdown.tsx`, `src/components/RoomResults.tsx`, `src/components/RoomView.tsx`, `src/store/roomStore.ts` (targeted edits) — Add full 9-mode selector in lobby with compatible pack filtering, pass mode-specific actions, and render mode-specific showdown/results/share cards.
22. `src/components/HomeView.tsx`, `src/components/PassAndPlayView.tsx`, `src/App.tsx` (targeted edits) — Hub links for all 7 games / 9 routes (Private Rooms still hidden unless `VITE_ROOM_SERVER_URL` is set) and Pass-and-Play mode support where appropriate.
    - Verify: `npm run test:coverage`, `npm run typecheck`, `npm run build`, plus static purity / emoji / `any` / `!` audit.
    - Commit: `Add Phase 4 solo and room UI for all remaining modes`

## Spec Gaps and Proposed Resolutions for Phase 4

1. **2-player Deck Rating formula for new modes (7.4 vs 6.2-6.5):** When 3+ voters exist, voting runs normally. When exactly 2 players (and 0 spectators) remain, propose these opinion-labelled tie-breakers:
   - `attack_defend`: `sum(effectiveTier(defenders))` on taste packs; `survival%` (`round(100 * def / (def + atk))`, `0` if `def + atk === 0`) on objective packs.
   - `top_5` / `top_10`: `sum((slotCount - rankIndex) * effectiveTier)` on taste packs; lower `chaosScore` (tie-break higher weighted sum) on objective packs.
   - `tier_list_classic` / `tier_list_capped`: alignment score `sum(5 - abs(rowTarget - effectiveTier))` where `S=5, A=4, B=3, C=2, D=1, F=1` (clamped `>= 0`).
   - `briefcase` / `budget`: `sum(powerScore)` on objective packs; `sum(cost)` on taste packs (explicitly labelled deck's opinion, not fact).
2. **`budget` slot selection with 5-slot packs (4 vs 5.2 & 6.5):** Curated blueprint packs have 5 slots so `briefcase` can play 5 rounds and `budget` samples 4 slots (preserving original slot order via seeded shuffle). Default wallet is `pack.defaultBudget` (`15`), validated `>= 4`.
3. **`briefcase` timeout when no case is open yet (6.4 vs 7.2):** `SPEC 7.2` says timeout opens a random case and locks; `SPEC 6.4` says timeout after opening locks the opened case. Add a clean helper or action `{ type: "openAndLock", caseIndex }` used strictly by `RoomCore` timeout when `openedCaseIndex === null`; client messages may only send `open`, `lock`, or `swap`.
4. **Tier List deck size selection (6.3):** Default `tier_list_classic` and `tier_list_capped` to `12` items, with a toggle/query param `?size=15` for `15` items (matching both rows of `SPEC 6.3`).
5. **Solo vs Room forced last slot in `cappedPlacement` (6.3 vs 7.2):** Solo highlights the only free slot and waits for the player's tap (`SPEC 6.3`). Rooms auto-lock forced moves during `collecting` (`SPEC 7.2`).
6. **Objective blueprint `powerScore` validation (4 & 9):** Require `powerScore` (1-5) on every option of `objective` `slot_blueprint` packs inside `scripts/validate-packs.ts` so survival/power/value-steal math never relies on missing data.
7. **RoomHost pack loading interface (3 & 7.6):** Keep `RoomHost` backwards-compatible by adding an optional `loadAnyPack` (or `loadBlueprintPack`) dependency alongside `loadPack`, defaulting `loadAnyPack` to `loadEntityPack` for existing tests if unset.
8. **Chunk size warning (non-blocking):** `dist/assets/index-*.js` is already 613 kB; Phase 4 adds 4 solo views + 1 room view. Optionally lazy-load mode views via `React.lazy` + `Suspense` in `App.tsx` if bundle exceeds ~750 kB, or note for Phase 7 Lighthouse >= 85.

## Phase 4 Gate Verification Checklist

- `src/engine/**`, `src/room-core/**`, `src/adapters/host/**` all >= 90% line coverage.
- `cappedPlacement` property tests verify capacities never exceeded.
- `briefcase` leak test proves zero unopened option IDs/names/costs/`powerScore`/`sabotage` in serialized `view()`.
- `budget` property tests verify a legal option always exists and `totalSpend <= wallet`.
- `npm run validate:packs` passes across all 12 packs (3 Phase 1 + 9 Phase 4), with uncertain entries listed for human review.
- Every mode works solo AND in a room (verified via automated tests + manual smoke checklist for the user).
- Stop at Phase 4 Gate before Phase 5 (`/create`) or any Vercel deploy.
