# Phase 3 Implementation Plan: Blind $20 Auction

Source of truth: `docs/SPEC.md` (sections 3.1, 3.2, 5.1, 6.1, 7.1-7.5, 8, 12, and 14).
Hosting decision in effect: Option B (Vercel static app + Render `adapters/node`). `RoomCore` and `auction` engine stay completely host-agnostic.

**Guardrails:**
- Do NOT run `npx vercel --prod` during Phase 3 without explicit user approval.
- Do NOT set up Render yet.
- Create or edit one file at a time. Write each module's test immediately after the module, run it, and commit after each module passes.
- `src/engine/`, `src/room-core/`, and `src/protocol/` remain pure (no React, DOM, network, `Date.now`, `Math.random`, or `setTimeout`).
- `src/engine/**`, `src/room-core/**`, and `src/adapters/host/**` remain >= 90% line coverage.
- No emojis anywhere.

## Scope

In scope:
- Pure `auctionEngine` (`src/engine/auction.ts`) supporting `open` (default) and `sealed` bidding, `rosterSize = 5` (deck `10`) and fast mode `rosterSize = 4` (deck `8`), auto-fill at `$1` one flip at a time, and invariant `budget >= emptySlots`
- Pure seeded solo AI bidder (`src/engine/auctionAi.ts`), never seeing future items, noise computed once per item index
- `fast-check` property test with **>= 10,000 random games** verifying full rosters, zero negative wallet, `budget >= emptySlots` at every step, and spend `<= 20`
- Serialized `view()` leak test asserting zero future items, zero `tier`/`sabotage`/`powerScore` mid-game, and (in `sealed` mode) zero opponent bids, prices paid, or opponent wallet before game end
- Auction support in `RoomCore`, `protocol`, `RoomHost`, and UI (2 seated bidders; in rooms of 3+ players host selects the 2 seated bidders, defaulting to first 2 ready players; remaining players watch and vote at showdown)
- `"outbid"` synthesized Web Audio cue in `src/lib/sound.ts`
- Solo Auction (`/play/auction`), Auction Pass-and-Play (2 players on 1 phone with `"Pass to <name>"` privacy covers for sealed bids / open turns), Room Auction (open & sealed, spectators, voting), and Canvas 2D Auction share card
- Seed links `/play/auction?pack=<slug>&v=<version>&seed=<seed>&bidding=<open|sealed>&fast=<0|1>`

Out of scope for Phase 3:
- `attack_defend`, `cappedPlacement` (`top-5`, `top-10`, `tier-list-classic`, `tier-list-capped`), `briefcase`, `budget`, Phase 4 packs (Phase 4)
- `/create` creative mode and `uploadPack` (Phase 5)
- AI pack generator (Phase 6)
- Render deployment (Phase 7)
- Visual revamp (`docs/BACKLOG.md`)

## File Creation Order and Commit Checkpoints

### Stage 1: Auction Engine and AI Bidder
1. `src/engine/types.ts` (targeted edit) — Add `AuctionBidding`, `AuctionConfig`, `AuctionWonItem`, `AuctionPlayerState`, `AuctionAction`, `AuctionLastAward`, `AuctionState`, `AuctionView`, `AuctionSummary`, and `DEFAULT_AUCTION_CONFIG` (`budget: 20`, `rosterSize: 5`, `bidding: "open"`).
2. `src/engine/auction.ts` — Pure `auctionEngine` implementing `Engine`:
   - `maxLegalBid(budget, rosterSize, rosterLength) = budget - (rosterSize - rosterLength - 1)`.
   - Open bidding: opener alternates strictly by `itemIndex` (`0 -> p0`, `1 -> p1`, ...); opener MUST bid `>= 1` (no opening pass); responder raises (`> currentBid` and `<= maxLegalBid`) or folds; if responder's `maxLegalBid <= currentBid`, responder auto-folds immediately and winner pays `currentBid`.
   - Sealed bidding: both submit `0..maxLegalBid` (`0` = pass); higher bid wins and pays it; tie goes to priority player (alternates by `itemIndex`) at tied amount; both `0` gives priority player the item for `$1`.
   - Auto-fill: once one roster is full, each remaining item flips one step at a time (`{ type: "claimAutoFill" }`) into the non-full roster at `$1`.
   - `autoAction`: open opener -> `$1`, open responder -> fold; sealed -> `0`.
   - `view(state, playerId)`: strips future items, `tier`, `sabotage`, `powerScore`; in `sealed` mode hides opponent's pending bid, winning prices on all items, and opponent's wallet until `isOver(state) === true`.
   - `summary(state)`: both rosters, prices paid, total spend, biggest steal (`max(effectiveTier - price)`), Deck Rating (`sum(effectiveTier)`), `basis`.
3. `src/engine/__tests__/auction.test.ts` — Unit tests + **fast-check >= 10,000 random games** (both open and sealed, standard 5 and fast 4) asserting full rosters, no negative wallet, `budget >= emptySlots` at every single step, spend `<= 20`, auto-fill one card per flip, open/sealed tie & double-zero rules, bad-action error returns, and strict `view()` leak test (including sealed wallet/price hiding).
   - Verify: `npm run test:coverage` (`src/engine/**` >= 90%).
   - Commit: `Add pure auction engine and 10,000-game property tests`
4. `src/engine/auctionAi.ts` — Pure seeded AI bidder:
   - `base` by tier 5..1 = `8, 6, 4, 2, 1`; traps = `1`.
   - `noise = 0.8 + createSeededRng(seed + ":ai:" + itemIndex)() * 0.4` (computed once per item index, never re-rolled per raise).
   - `ceiling = clamp(round(base * noise * (budget / emptySlots) / 4), 1, maxLegalBid)` (guard `emptySlots >= 1`).
   - Open: raises by `$1` while `currentBid + 1 <= ceiling` (opener bids `1`, or raises to `currentBid + 1` when raising); else folds.
   - Sealed: bids `Math.max(0, ceiling - penalty)` where `penalty` (`0` or `1`) is seeded once per item index.
5. `src/engine/__tests__/auctionAi.test.ts` — Verifies determinism, never-exceeds-`maxLegalBid`, noise never re-rolled across repeated raises on the same item, zero dependence on future items, trap valuation = `1`, and sealed `ceiling - 0|1` bounds.
   - Commit: `Add seeded auction AI bidder and tests`

### Stage 2: RoomCore, Protocol, and Host Support for Auction
6. `src/room-core/types.ts` (targeted edit) — Extend `RoomMode` (`"keep_cut" | "auction"`), `RoomConfig` (`bidding: "open" | "sealed"`, `rosterSize: 4 | 5`, `auctionSeatIds: [string, string] | null`), `RoomState` (`auctionState: AuctionState | null`), `RoomEvent`, and whitelisted `AuctionCollectingRoomView` / `AuctionRevealRoomView` / `AuctionShowdownRoomView`.
7. `src/room-core/view.ts` (targeted edit) — Project auction views per phase without leaking `seed` before `results`, future items, `tier`/`sabotage` before `showdown`/`results`, or sealed prices/opponent wallet before `showdown`/`results`.
8. `src/room-core/roomCore.ts` (targeted edit) — Support `mode === "auction"`:
   - Seat selection (2 bidders; defaults to first 2 ready players, falling back to first 2 connected players by `orderSeq`; host can update via `configure`).
   - Auction timers: open opening bid `12 s`, open raise/fold `7 s`, sealed `12 s`, reveal `3 s` after each item award (and for each auto-fill flip!).
   - Timeout applies `auctionEngine.autoAction` (`$1` opener / fold responder in open; `0` in sealed).
   - Unseated room members watch and vote at showdown (if 3+ voters total).
   - Explicit leave by a seated bidder ends the game (`last_standing`).
9. `src/room-core/__tests__/auctionRoom.test.ts` — Tests seat selection, open/sealed turn order, 12 s / 7 s timers, timeout auto-actions, sealed secrecy across bidders & spectators, auto-fill reveal, spectator voting, bidder leave, and rematch.
   - Verify: `npm run test:coverage` (`src/room-core/**` >= 90%).
   - Commit: `Add auction mode support to RoomCore and views`
10. `src/protocol/messages.ts` & `src/protocol/__tests__/messages.test.ts` (targeted edits) — Extend `ConfigureMessageSchema` (`mode`, `bidding`, `rosterSize`, `auctionSeatIds`) and `ActionMessageSchema` to accept auction actions (`bid`, `fold`, `sealedBid`).
11. `src/adapters/host/roomHost.ts` & `src/adapters/host/__tests__/roomHost.test.ts` (targeted edits) — Sample `rosterSize * 2` (`8` or `10`) items via `sampleEntityDeck(pack, deckSize, "auction", seed)` when `mode === "auction"` (uniform shuffle, not late-trap).
    - Commit: `Extend protocol and RoomHost for auction rooms`

### Stage 3: Client Audio, Router, Solo Auction, Pass-and-Play, and Room Auction UI
12. `src/lib/sound.ts` (targeted edit) — Add synthesized `"outbid"` Web Audio cue.
13. `src/lib/seed.ts` & `src/lib/router.ts` (targeted edits) + tests — Add `/play/auction` route with `pack`, `v`, `seed`, `bidding`, and `fast` query params.
14. `src/lib/auctionShareCard.ts` & `src/lib/__tests__/auctionShareCard.test.ts` — Canvas 2D Auction share card and plain-text summary (both rosters, prices, total spend, biggest steal, Deck Rating, explicit opinion label on `taste` packs, seed link, zero emojis).
15. `src/components/AuctionSoloView.tsx` — No-scroll `360x640` solo Auction vs AI (`open`/`sealed`, `5`/`4` fast mode, `maxLegalBid` cap guard, one-tap auto-fill flip button, end screen with biggest steal & Deck Rating opinion labels, share card modal).
16. `src/components/AuctionPassAndPlay.tsx` — 2-player single-phone Auction (uses `"Pass to <name>"` privacy screen before sealed bids and open turns, reuses `auctionEngine` cleanly).
17. `src/components/RoomAuctionGame.tsx` — Room Auction UI for both seated bidders and spectators (open turn highlight, raise/fold buttons + timer, sealed hidden-bid slider/buttons, `"AWARDED"` 3 s reveal hiding sealed prices/wallets, auto-fill flips).
18. `src/components/RoomLobby.tsx`, `src/components/RoomView.tsx`, `src/components/HomeView.tsx`, `src/components/PassAndPlayView.tsx`, `src/App.tsx` (targeted edits) — Wire mode picker (`Keep 5 / Cut 5` vs `Blind $20 Auction`), `bidding` (`open`/`sealed`), fast mode (`4` vs `5`), host 2-seat bidder selector in 3+ player rooms, and `/play/auction` route.
    - Verify: `npm run test:coverage`, `npm run typecheck`, `npm run build`.
    - Commit: `Add solo, pass-and-play, and room Auction UI`

## Spec Gaps / Proposed Resolutions for Phase 3

1. **Sealed bidding wallet/price visibility mid-game (6.1):** Only the winner is announced after each item; prices paid and the opponent's wallet remain hidden until `isOver === true` / `showdown`. Each bidder sees only their own wallet and own prices paid.
2. **Open bidding auto-fold (6.1):** When player A raises to `currentBid` and player B's `maxLegalBid <= currentBid`, player B auto-folds immediately inside `reduce` (no dead tap turn), awarding the item to A at `currentBid` and surfacing an `autoFolded: true` flag for the UI/reveal banner.
3. **Auto-fill step control (6.1):** Represent auto-fill with an explicit action (`{ type: "claimAutoFill" }`) so solo flips one card per tap (no auto-timer) and rooms run the `3 s` reveal per auto-filled card.
4. **AI sealed bid when `ceiling === 1` (6.1):** `ceiling - penalty` (with `penalty` in `{0, 1}`) gives `0` or `1` (pass or `$1`), matching `"bids ceiling minus 0 or 1"` literally while keeping `0` legal in sealed mode.
5. **Auction room seat default with <2 ready players (7.3):** Default to first 2 ready players; if fewer than 2 are ready, fill remaining seat(s) from the earliest-joined connected players (`orderSeq`).
6. **Biggest steal tie-break (6.1):** Highest `effectiveTier - price`, tie-breaking by higher `effectiveTier`, lower `price`, then earlier item index.
7. **Auction room timers vs `turnTimerSec` (6.1 & 7.2):** Auction always uses `12 s` (opening/sealed) and `7 s` (subsequent open turns), ignoring Keep/Cut's `turnTimerSec`.

## Phase 3 Gate Verification Checklist

- `fast-check` runs **>= 10,000 random Auction games** (open & sealed, rosterSize 4 & 5) with full rosters, no negative wallet, `budget >= emptySlots` at every step, and spend `<= 20`.
- `src/engine/**`, `src/room-core/**`, `src/adapters/host/**` all >= 90% line coverage.
- Serialized leak test proves zero future items, zero `tier`/`sabotage`, and zero sealed prices/opponent wallets before game end.
- Manual gate before Phase 4: 20 manual Auction games with no stuck state (user playtest).
- Note: also decide before Phase 3 ends whether to push the Phase 2 `Daily Deck` + `Pass & Play` update to Vercel (no deploy without approval).
