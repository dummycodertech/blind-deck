# SPEC: Blind-Decision Party Game Hub

This file is the single source of truth. If chat instructions, your own assumptions and this file disagree, ask before writing code.

## 0. How you (the agent) must work

1. Read this whole file before doing anything.
2. First deliverable: create `AGENTS.md` at the repo root containing exactly the block in section 0.1, then an implementation plan for Phase 1 only. Write no application code until the plan is approved.
3. Build one phase at a time (section 14). At the end of each phase, run the checks, report results, and STOP.
4. Do not rely on memory for package versions or APIs. Check the registry or official docs, use current stable releases, and commit the lockfile.
5. If a rule here is impossible or self-contradictory, say so and propose a fix. Do not silently work around it.

### 0.1 Contents of AGENTS.md

```markdown
# Project rules
- Source of truth: docs/SPEC.md. Re-read the relevant section before each task.
- Work on one phase at a time. Stop at every phase gate.
- Create or edit one file at a time. When fixing a bug, make a targeted edit and cite file and line numbers. Do not rewrite working files.
- No emojis in code, comments, UI copy, commit messages or logs.
- Mark comment sections with ">>>" dividers, e.g. // >>> REDUCER
- TypeScript strict. No `any`. No non-null assertions without a comment saying why.
- src/engine and src/room-core are pure: no React, DOM, network, Date.now, Math.random, setTimeout.
- Every rule change needs a test. Never delete or weaken a test to make it pass.
- Free tiers only. No paid service, no key that needs a payment card.
- No secrets in the repo or in client code.
```

## 1. Product

A mobile-first web hub of fast party games built on one loop: blind reveal, irreversible choice, regret reveal, argue with friends. Guest names only, no accounts. Play solo, pass-and-play on one phone, or in private rooms.

Inspired by the YouTube channel "Makeshift Project". Use no channel name, logo, footage or branding in the app.

Design principles, in priority order:
1. Tension: the player never knows what comes next.
2. Finality: no undo.
3. Regret: always show what was missed.
4. Togetherness: friends see the same thing at the same moment.
5. Speed: a solo round takes about a minute.

## 2. Stack

- Vite, React, TypeScript (strict), single-page app
- Tailwind CSS
- Motion (the `motion` package, formerly Framer Motion)
- Zustand for app, session and lobby UI state
- zod for every external input
- lz-string for private pack links
- Vitest and fast-check for tests
- @fontsource packages so fonts work offline

Hosting is Vercel (static app) plus Render (rooms and API), see section 13. Engines and RoomCore must not depend on either.

Routing uses a minimal History API router (no extra router dependency; requires SPA fallback on static hosts). Share-card PNG export uses the Canvas 2D API directly (no HTML-to-image library).

## 3. Architecture

```
UI (React) -> Transport -> Adapter -> RoomCore -> Engines -> Sampler/RNG
```

- **Engines**: pure reducers holding game rules. `rng.ts` and `sampler.ts` live inside `src/engine/` (and `src/schemas/` is pure zod-only), so the purity rules in `AGENTS.md` and the >= 90% coverage target apply to them automatically.
- **RoomCore**: pure reducer holding lobby, turns, timers, votes.
- **Adapters**: thin host wrappers. Only they touch sockets, clocks and storage.
- Solo calls the engines directly, with no server. Pass-and-play runs `RoomCore` in memory on one phone (capped at 4 players; skips handoff for forced moves), with no server.

### 3.1 Engine contract

```ts
type Rng = () => number;
type EngineError = { code: string; message: string };
type Result<S> = { ok: true; state: S } | { ok: false; error: EngineError };

interface Engine<Config, Deck, State, Action, View, Summary> {
  init(deck: Deck, config: Config): State;
  reduce(state: State, action: Action): Result<State>;
  legalActions(state: State, playerId: string): Action[];
  autoAction(state: State, playerId: string, rng: Rng): Action; // used on timeout
  view(state: State, playerId: string): View;
  isOver(state: State): boolean;
  summary(state: State): Summary;
}
```

Rules:
- State is plain JSON (no Map, Set, class instances or functions).
- Reducers never throw on bad input; they return an error.
- `twoBucket`, `cappedPlacement`, `briefcase` and `budget` are single-player engines instantiated once per player by `RoomCore` (each player gets the same sampled deck). `auction` is a shared 2-player engine and receives `playerIds` via `config`.
- In `RoomCore`, client actions are wrapped as `{ turn, action }`; `playerId` comes from the authenticated session, never trusted from the client payload.
- `view()` never includes unrevealed items, unopened case contents, future levels, or other players' secret choices.
- `view()` never includes `tier`, `sabotage`, or `powerScore` during active play; reveal those fields only at game end (`isOver(state) === true` / `summary()`). Option `cost` stays visible in `budget` (prices are public), and stays hidden inside unopened cases in `briefcase`.

### 3.2 Five engines, seven modes

| Engine | Modes |
|---|---|
| `auction` | Blind $20 Auction |
| `twoBucket` | Keep 5 / Cut 5, Attack vs. Defend |
| `cappedPlacement` | Blind Top 10 / Top 5, Blind Tier List |
| `briefcase` | Pick A Case |
| `budget` | Budget Builder |

A mode is an engine plus a config object (labels, capacities, deck size, end card). Adding a skin must need no new engine code.

## 4. Data

Two pack types. Define them as zod schemas and infer the TS types from the schemas.

```ts
type Level = 1 | 2 | 3 | 4 | 5;

interface PackBase {
  schema: 1;
  id: string;
  slug: string;
  version: number;              // bump on ANY content change
  title: string;                // max 60 chars
  description: string;          // max 140 chars
  basis: "taste" | "objective"; // controls whether ratings are shown
  source: "curated" | "ai_cached" | "private_custom";
}

interface EntityItem {
  id: string;
  name: string;                 // max 40 chars
  subtitle?: string;            // max 60 chars
  image?: string;               // https, upload.wikimedia.org only
  wikiTitle?: string;           // exact article title, avoids ambiguous lookups
  tier: Level;                  // 5 elite, 4 strong, 3 solid, 2 weak, 1 fodder/trap
  sabotage?: boolean;           // deliberate comedy trap (recommend tier 1)
  tags: string[];               // required; empty array [] allowed
}

interface EntityPoolPack extends PackBase {
  modeType: "entity_pool";
  compatibleModes: Array<"auction"|"keep_cut"|"attack_defend"|"blind_top"|"blind_tier">;
  items: EntityItem[];          // curated & ai_cached: 30-50; private_custom: 10-100
}

interface SlotOption {
  id: string;
  name: string;                 // max 40 chars
  subtitle?: string;            // max 60 chars
  image?: string;               // https, exact hostname upload.wikimedia.org
  wikiTitle?: string;
  cost: Level;
  powerScore?: Level;           // objective packs only
  sabotage?: boolean;
}

interface BlueprintSlot {
  id: string;
  label: string;                // max 40 chars
  options: SlotOption[];        // 6-10
}

interface SlotBlueprintPack extends PackBase {
  modeType: "slot_blueprint";
  compatibleModes: Array<"briefcase"|"budget">;
  defaultBudget: number;        // positive integer, default 15
  slots: BlueprintSlot[];       // 4-5, each with at least one option per cost 1-5
}
```

Validation rules:
- `id`, `slug`, item `id`, slot `id` and option `id`: non-empty identifier strings (lowercase/alphanumeric with `-` or `_`, max 64 chars).
- `version`: positive integer (`>= 1`).
- Item `id`s, slot `id`s and option `id`s must be unique within their parent pack/slot.
- `image`: HTTPS URL with exact hostname `upload.wikimedia.org` (reject prefix spoofing such as `upload.wikimedia.org.evil.com`).
- `compatibleModes` keys map via a mode registry to kebab-case route slugs under `/play/:mode` (section 8).

Rating rules:
- `tier` always drives deck balance.
- In `taste` packs, never present `tier` or `cost` as objective truth. Any rating or steal metric shown for a `taste` pack must be explicitly labelled as the deck's opinion, not fact. No hidden "gotcha" quality.
- `powerScore` is allowed only when `basis === "objective"`.

## 5. Randomness and deck sampling

- `cyrb128` hash (first 32-bit word `h1 >>> 0`) into `mulberry32`. Fisher-Yates shuffle iterates `i = length - 1` down to `1`, picking `j = Math.floor(rng() * (i + 1))`.
- Seed string: `${pack.id}@${pack.version}:${mode}:${seed}`.
- Client-generated `seed`: 8 characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ` via `crypto.getRandomValues` (using `byte & 31` for unbiased selection).
- Shareable seed link format: `/play/:mode?pack=<slug>&v=<version>&seed=<seed>`. If the loaded pack version differs from `v`, show a warning that the deck may differ.
- Sort pack items by `id` before sampling, so JSON order never affects results.
- Same inputs must give identical output on every device.

### 5.1 Entity deck curve

Supported deck sizes are `5 | 8 | 10 | 12 | 15`; any other size returns a validation error.

| Deck size | Elites (tier 5) | Traps | Weak (tier 2) |
|---|---|---|---|
| 5 | 1-2 | 1 | 0 |
| 8 | 1-2 | 1 | 1 |
| 10 | 1-3 | 1 | 1 |
| 12 | 2-3 | 1 | 2 |
| 15 | 2-4 | 2 | 2 |

- Partition the sorted pool into disjoint buckets: all `sabotage === true` items enter the trap pool regardless of `tier`; remaining items are grouped by `tier` (5..1).
- Elite count is drawn uniformly from the range by the seeded RNG.
- A trap is drawn from the trap pool; if none are left, a tier 1 item; if no tier 1 items are left, fall back to the nearest available tier (ties go to the lower tier).
- Remainder `r = size - elites - traps - weak`: tier 4 gets `ceil(r/2)`, tier 3 gets `floor(r/2)`.
- Shortfall: take from the nearest tier (ties go to the lower tier). Never duplicate. If the pack has fewer items than the deck size, return a validation error.
- If non-trap items run out before the deck is full, fill the remaining places with unused traps. The late-trap rule applies only to the number of traps in the table.
- `twoBucket` only: let `split = Math.ceil(size * 0.6)` so the first 60% is `[0, split)` and the last 40% is `[split, size)` (6/4 for size 10, 9/6 for size 15, 3/2 for size 5, 5/3 for size 8). Each trap independently lands in the last 40% with probability 0.7, otherwise in the first 60%; if the chosen zone is full, place it in the other zone. All other modes use a uniform shuffle.

### 5.2 Blueprint sampling

- `budget`: 4 slots (if the pack has 5, choose 4 via seeded shuffle while preserving original slot order); per slot exactly one option at each cost 1-5, sorted ascending.
- `briefcase`: 4 or 5 slots; per slot one option at each cost 1-5 plus a sixth (a sabotage option if available, else a second cost 2-4, else any remaining unused option in that slot), shuffled into cases 1-6.

## 6. Game rules

### 6.1 Auction

Config: `budget = 20`, `rosterSize = 5` (fast mode 4), `deckSize = 2 * rosterSize`, `bidding = "open" | "sealed"`. Two bidders.

`maxLegalBid = budget - (rosterSize - roster.length - 1)`

Open bidding (default):
- The opener (and sealed-bid priority player) alternates strictly by item index (0: player 1, 1: player 2, ...). The opener MUST bid at least $1; there is no opening pass.
- The other player raises (higher than current, within their max) or folds.
- Turns alternate until one folds. The other wins at the current bid.
- A player whose max does not exceed the current bid folds automatically.
- Timers: 12 s for the opening bid, 7 s for each later turn. Timeout: opener bids $1, responder folds.

Sealed bidding:
- Both submit 0 to max at once. 0 means pass. 12 s; timeout is 0.
- Higher bid wins and pays it.
- Tie: the priority player (alternates every item) wins and pays the tied amount.
- Both 0: the priority player takes it for $1.
- Only the winner is announced. Prices and the opponent's wallet stay hidden until the end.

Auto-fill: once one roster is full, each remaining item flips one at a time (one step per flip) into the other roster at $1. The reserve rule guarantees `budget >= emptySlots`. Assert this invariant; there is no $0 case.

Solo AI bidder (never sees future items):
- `base` by tier 5..1 = 8, 6, 4, 2, 1; traps = 1.
- `ceiling = clamp(round(base * noise(0.8..1.2) * (budget / emptySlots) / 4), 1, maxLegalBid)` (guard `emptySlots >= 1`). `noise` comes from the seeded `Rng` and is computed once per item (keyed by item index), never re-rolled per raise.
- Open: raises by $1 while within the ceiling. Sealed: bids ceiling minus 0 or 1.

End screen: both rosters, prices, total spend, biggest steal (highest `effectiveTier - price`), and Deck Rating (sum of `effectiveTier`), where `effectiveTier = sabotage ? 0 : tier`. On `taste` packs, label both metrics as the deck's opinion, not fact.

### 6.2 Two-bucket (Keep/Cut, Attack/Defend)

- Deck of 10, two buckets of 5. One item at a time. Choice is permanent.
- The engine stays action-driven: when a bucket is full, `place` accepts only the non-full bucket and rejects the full bucket as illegal. Every remaining item still flips one by one.
- In solo UI, show the forced banner with a single thumb-reach button to confirm and flip the next forced item (no auto-timer; honours `prefers-reduced-motion`). In rooms, forced moves auto-lock and flip during the 3 s synchronized reveal.
- Banners: Keep/Cut shows "FORCED KEEP" or "AUTO-CUT: MISSED". Attack/Defend shows "FORCED TO DEFEND" or "SENT TO ATTACK".
- Attack/Defend: keep means defender, cut means attacker.
- Keep/Cut end card: the five kept, the five lost, and the `K/C` choice sequence in the plain-text share card (same pattern as Daily Deck in section 8). Live match percentage with friends is computed in rooms (Phase 2).
- Attack/Defend end card: "Defending you" against "Coming for you". Show a survival estimate only for objective packs: `round(100 * def / (def + atk))` over summed `effectiveTier` (`sabotage ? 0 : tier`), outputting `0` if `def + atk === 0`.

### 6.3 Capped placement

- Place each item into a bucket with free capacity. No moving or swapping.
- Config selects `Top 5` vs `Top 10`, and `Tier List classic` vs `capped` with deck size `12` or `15`.
- Top 10: ten rank buckets of capacity 1. Top 5: five. On the last item, highlight the only free slot; the player still taps it.
- Tier List, classic: S, A, B, C, D, F with no caps, deck 12 or 15.
- Tier List, capped: 12 items = 1,2,3,3,2,1; 15 items = 2,3,3,3,2,2. A full row shows FULL and is disabled.
- Chaos Score (Top N, objective packs): among pairs with different `effectiveTier` (`sabotage ? 0 : tier`), the percentage where the lower tier is ranked higher (output `0` if no comparable pairs). A trap at `#1` (Top N) or in `S` tier (Tier List) earns a badge in any pack.

### 6.4 Pick A Case

- Per round: category title, six closed cases. Player opens one.
- Then: LOCK IT, or SWAP (tap another closed case; it opens and locks immediately). One swap per round.
- On timeout after a case is already open (before lock/swap), lock that already-opened case instead of opening a new random one.
- After locking, open the rest with a staggered reveal, distinguishing the originally opened case from the swapped-in case. In rooms, do this only after every player has locked.
- Summary shows the locked pick per round; at game end reveal `cost` (and `powerScore` for objective packs).

### 6.5 Budget Builder

- Wallet `config.budget ?? pack.defaultBudget` (default `$15`; must be `>= slotCount`, else validation error), four levels, five options priced $1-$5. Only the current level is visible.
- `maxAffordable = wallet - levelsRemainingAfterThisOne`. Disable anything above it with the label "Keep $1 per level".
- `powerScore` stays hidden during play and is revealed only at game end.
- End card: four picks and total spent. Label the $1-$2 picks "Cheapest picks". Use "Value steal" only when `powerScore - cost >= 2`.

## 7. Rooms

### 7.1 RoomCore

```ts
roomReduce(state: RoomState, event: RoomEvent, now: number):
  { state: RoomState; outbox: Outbound[]; alarmAt: number | null }
```

No timers inside. `alarmAt` is always the minimum of all active deadlines (turn timer, 3 s reveal timer, countdown, per-player 30 s disconnect grace, 60 s host migration, and 10 min empty-room deletion). The adapter schedules `alarmAt` and sends back an `alarm` event. `RoomState` is JSON, so any adapter can persist it.

Phases: `lobby -> countdown -> collecting -> reveal -> ... -> showdown -> voting -> results`

- `countdown`: 3 s. `reveal`: 3 s. `showdown`: ends when the host sends `advance`, or after 60 s. `voting`: lasts 30 s and keeps all builds visible.

### 7.2 Synchronized reveals (the core feature)

- Everyone sees the same item at the same moment, chooses in secret, then all choices flip together for 3 s.
- The HUD shows who has locked in, never what they chose.
- Default turn timer 20 s (host can set 10, 20, 30 or off). Timeout applies `autoAction`, seeded by room seed, turn and player: twoBucket and placement pick a random legal target; briefcase opens a random case and locks; budget buys the $1 option.
- A player whose move is forced is locked in automatically.
- Auction uses its own turn order (6.1).
- Pass-and-play is the same lockstep on one phone (capped at 4 players), with a "Pass to <name>" cover screen before each secret choice; forced moves skip the handoff cover screen.

### 7.3 Lobby, identity, reconnect

- Code: 5 characters from `23456789ABCDEFGHJKLMNPQRSTUVWXYZ`, generated with `crypto.getRandomValues`, checked for collision. Invite route `/room/:code`.
- Names: 1-16 chars, trimmed, unique in the room.
- Up to 8 players and 12 spectators. Auction seats 2 (in rooms with more than 2 players, the host selects the 2 seated bidders, defaulting to the first 2 ready players); others watch. Late joiners spectate until rematch.
- Server issues a `rejoinToken`. Store it per room in localStorage (sessionStorage under the local dev transport, so two tabs are two players). A returning token restores seat, wallet and choices.
- Disconnect: 30 s grace, then turns auto-play. Disconnect events carry a `connectionId`; a new connection with the same `rejoinToken` replaces the old one, and the old socket's close is ignored. If no seated player is connected, pause the game (no turn timers or auto-actions; only the empty-room deadline runs).
- Explicit player `leave` mid-game removes that player from auto-play, voting, and results.
- Host gone for 60 s (silent disconnect): longest-present connected player becomes host. On explicit host `leave`, migrate immediately.
- Set the empty-room deletion deadline when a room is created, and delete the room and any private pack 10 minutes after the last connection closes. Cap active rooms at 200.
- Rematch with a new seed or switch mode without leaving the room.

### 7.4 Voting

- Require at least 2 players to start a room game.
- 3 or more voters (players plus spectators): one vote each, not for yourself. Ties share the win.
- Exactly 2 players and no spectators: skip voting. Compare Deck Rating, labelled as the deck's opinion, not fact.
- If voters drop from 3+ to 2 during voting, fall back to Deck Rating comparison (labelled as the deck's opinion). If only 1 player remains due to leaves/disconnects, skip voting and show results.

### 7.5 Protocol

zod discriminated unions.

- Client: `join` (with optional `rejoinToken`), `ready`, `configure` (host), `uploadPack` (host), `start`, `action { turn, action }`, `advance` (host, ends `showdown`), `vote`, `rematch`, `leave`
- Server: `welcome { playerId, rejoinToken }`, `snapshot { seq, view }`, `error { code, message }`

Create rooms via `POST /api/rooms` (returns a collision-checked 5-char code, enforces the 200 active-room cap and IP rate limit). Check the `Origin` header on WebSocket upgrades; in production, fail closed if `ALLOWED_ORIGINS` is unset. Rate-limit by client IP (using `CF-Connecting-IP` / trusted `X-Forwarded-For` behind Render's proxy when configured).

Send a full per-player snapshot on every change (no deltas). Reject actions with a stale `turn`. Limit messages to 64 KB (sufficient for 60 KB custom pack JSON plus envelope overhead) and 10 per second per connection.

The room seed and deck stay on the server. Clients receive the seed only at results, for sharing.

### 7.6 Adapters

- `adapters/local`: BroadcastChannel; one tab runs RoomCore. Same-browser testing.
- `adapters/node`: Node plus `ws`, runnable on the LAN so real phones on the same Wi-Fi can test.
- `adapters/node` is also the Render production server.

Phones on a LAN address use plain HTTP, where `crypto.randomUUID` and `navigator.clipboard` are unavailable. Provide fallbacks (`crypto.getRandomValues` with `byte & 31` for unbiased 32-symbol codes, and a selectable text field).

## 8. UI and feel

Look: game-show studio. Tactile, loud at decisions, calm otherwise. No purple or indigo gradients, no glassmorphism, no generic dashboard cards.

| Token | Value | Use |
|---|---|---|
| canvas | #121214 | background |
| surface | #1D1D21 | panels |
| card | #F4F1EA | item cards, with #151515 text |
| accent | #FF6B1A | primary action |
| gold | #F2B705 | lock-in, winning bid |
| crimson | #D7263D | cut, attack, sabotage |
| emerald | #14A66B | keep, defend, value |

- Fonts: Bricolage Grotesque (display), Instrument Sans (UI), JetBrains Mono with tabular numbers (money, timers, ranks).
- Every decision screen fits 360x640 with no scrolling. Targets at least 48 px, primary actions in thumb reach.
- Motion: card flip about 350 ms, lock-in stamp, reveal stagger 120 ms. Never block input for more than 600 ms outside the reveal phase. Honour `prefers-reduced-motion`.
- Sound: short Web Audio synthesized cues (flip, lock, outbid, forced), no audio files, off by default. Optional vibration on lock.
- Accessibility: never signal by colour alone; visible focus; keyboard playable; announce reveals with `aria-live`.
- Routes: `/`, `/play/:mode`, `/room/:code`, `/create`, `/daily`. Use kebab-case mode slugs: `/play/keep-cut`, `/play/attack-defend`, `/play/top-5`, `/play/top-10`, `/play/tier-list-classic`, `/play/tier-list-capped`, `/play/auction`, `/play/briefcase`, `/play/budget`.

Share card: every finished game renders a card via the Canvas 2D API (wait for `document.fonts.ready`), exportable as PNG (with a download fallback) and as plain text. Load images with `crossOrigin="anonymous"`; wrap `canvas.toBlob()` in `try/catch` and fall back to monogram rendering on the share card if an external image taints the canvas.

Daily Deck: one Keep/Cut deck per day, seed = date in Asia/Kolkata (a config constant, formatted as `YYYY-MM-DD` using `Intl.DateTimeFormat.formatToParts`), pack rotating through curated packs. Persist date, pack id, version, and choices after every pick so refreshing resumes the same round; an in-progress round keeps its start date past midnight. Result text uses letters only, e.g. `Daily 2027-01-15  K K C K C C K C C K`.

## 9. Content

Curated packs live in `public/packs/<slug>.json` with a small `index.json`, loaded on demand.

`index.json` schema:
`{ schema: 1, packs: [{ id, slug, version, title, description, basis, modeType, compatibleModes, itemCount }] }`.

- Phase 1 (all `basis: "taste"`): IPL Legends, Anime Fighters, Fast Food.
- Phase 4: Superheroes, Football Legends, Movies, Dream Milkshake, Animals; blueprints Build GTA VII, Build a Superhero Movie, Build Your Dream Life, Defeat the Avengers (objective).

Writing rules:
- `curated` and `ai_cached` packs: 30-50 items with `tier 5 >= 6, tier 4 >= 8, tier 3 >= 8, tier 2 >= 4, traps >= 4`. The `tier 5/4/3/2` minimums exclude `sabotage: true` items; recommend setting `tier: 1` on traps.
- `private_custom` packs: 10-100 items with relaxed tier minimums.
- Middle options must be arguable. If the better of two is obvious, replace one.
- Traps are invented comedy entries ("Gully cricket uncle"), never a real person labelled as a joke.
- Keep subtitles for real people neutral (role/era only). Do not invent statistics or facts about real people.
- `scripts/validate-packs.ts` checks schema, curated item/tier counts, unique IDs, and exact parity between `index.json` and the `<slug>.json` files, and fails the build.
- List any pack content you are unsure about for human review.

Images: optional. Phase 1 uses typographic monogram cards only; live Wikipedia REST summary lookup is deferred to a later polish step (when enabled, cache in memory, skip disambiguation pages, fall back to monogram, and never block gameplay).

## 10. Private creative mode (Phase 5)

- `/create` with Entity Pool and Slot Blueprint builders.
- Bulk paste one item per line, then assign tier and trap with one tap each. Live validation.
- Save to localStorage under a versioned key, wrapped in try/catch. Export and import JSON.
- Share link: `#pack=` plus `compressToEncodedURIComponent`. Cap decoded JSON size at 60 KB (so valid packs fit inside the 64 KB room upload message limit), validate with zod, warn when the URL exceeds 8,000 characters and offer JSON export.
- Room play: host uploads the pack; it lives only in that room's state and is deleted with it.
- Treat all pack text as untrusted. No `dangerouslySetInnerHTML`.

## 11. AI pack generator (Phase 6)

`POST /api/generate-pack { topic, modeType }`, server side only.

- Provider, model and key from env vars (`LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY`), free tier. Commit `.env.example` only.
- Flow: normalize slug, check cache, call the model for JSON, validate with zod; entity_pool packs must meet the section 9 curated/ai_cached counts; slot_blueprint packs must meet the section 4 slot rules (4-5 slots, 6-10 options, every cost 1-5), retry once with the validation errors, cache, return.
- Cache behind a `PackCache` interface (memory in dev, persistent store chosen at deploy).
- Limits: topic max 60 chars; 5 generations per IP per day; a global daily cap below the provider quota; on 429 show "Try a ready-made pack".
- Pass the topic as data, never as part of the instructions.
- System prompt intent: return only JSON matching the schema; make middle options genuinely arguable; include at least 4 comedic invented traps; no hateful or sexual content; no private individuals; no made-up facts.
- AI packs are labelled "AI made" and have a report/regenerate button.

## 12. Tests

Engines, sampler and RoomCore need at least 90% line coverage.

- Determinism: same seed string gives identical decks; a golden-file test guards it.
- Sampler: counts per row of the 5.1 table; no duplicates; over 5,000 seeds the late-trap rate is 0.70 within 0.03.
- Auction: fast-check with at least 10,000 random games. Every game ends with full rosters, no negative wallet, `budget >= emptySlots` at every step, spend <= 20.
- Two-bucket: exactly 5 and 5 on every possible path (252 distinct outcomes, test them all).
- Placement: capacities never exceeded.
- Briefcase: one swap per round; no unopened contents in `view()`.
- Budget: a legal option always exists; total <= 15.
- RoomCore: reconnect, timeout, host migration, stale action, duplicate vote, self vote.
- Leak test: serialize every `view()` mid-game and assert no future item id, unopened case content, future level, `tier`, `sabotage`, or `powerScore` appears (until game end).

## 13. Hosting (decided: option B)

Hosting is decided: **Option B — Vercel (static app) plus Render (rooms and API)**. Cloudflare is dropped. Both services must stay on free tiers.

- **RoomCore** stays completely host-agnostic (no Vercel or Render dependencies in `src/room-core/`).
- **Vercel (static app)**: serves the Vite SPA with `vercel.json` rewrite fallback (`"source": "/(.*)"`, `"destination": "/index.html"`). Non-commercial use only on Vercel Hobby.
- **Render (`adapters/node` and API)**: runs `adapters/node` (WebSocket server) and the backend API. A free Render service sleeps when idle and may restart, so ping `/health` on page load, show a "Waking server" state, and accept that a restart ends live rooms. Keep the AI cache in an external free store. Keep per-IP and global generation counters in the external store, since a restart wipes memory. Restrict CORS to the app's origin.

## 14. Phases and gates

Each phase ends with: tests, typecheck and build passing; a short report of what was built, what deviates from this spec and why; then STOP.

**Phase 1: Vertical slice.** Project setup, schemas, RNG, sampler, `twoBucket`, Keep/Cut solo, 3 curated `taste` packs (monogram cards only), Canvas 2D share card + plain-text `K/C` sequence. Write each module's test right after the module, run it before the next file, store golden values as reviewed literals (never update them just to pass a test), and commit after each module passes.
Gate: playable on a phone at 360 px; a round completes in under 90 s; the same seed link gives the same deck on two devices. At the end of Phase 1, deploy the static preview to Vercel (option B) with `vercel.json` SPA fallback so seed links open directly. The user tests it with at least 5 friends before Phase 2; target 3 of 5 asking for another round.

**Phase 2: Rooms.** RoomCore, protocol, local and node adapters, lobby, synchronized reveals, rejoin, pass-and-play, Daily Deck.
Gate: 3 phones on one Wi-Fi finish a game (checked right after rooms UI, before pass-and-play and Daily Deck); locking one phone mid-game (both short and 60 s past-grace) and returning restores the seat.

**Phase 3: Auction.** Engine, AI bidder, open and sealed, pass-and-play, rooms, spectators.
Gate: property tests pass; 20 manual games with no stuck state.

**Phase 4: Remaining modes.** Attack/Defend, Top 5/10, Tier List, Pick A Case, Budget Builder, voting, remaining packs.
Gate: every mode works solo and in a room.

**Phase 5: Creative mode.** Section 10.
Gate: a pack survives export, import, share link and room play.

**Phase 6: AI generator.** Section 11.
Gate: 10 varied topics produce valid packs; cache hit makes no model call; limits enforced.

**Phase 7: Deploy.** Finalize the Render deployment for `adapters/node` (keeping `RoomCore` host-agnostic) and API, wire the Vercel static app to it, and write deploy steps and README. No Cloudflare adapter.
Gate: a full room game over mobile data on two networks; Lighthouse mobile performance at least 85.

## 15. Not in v1

Accounts, public pack gallery, chat, leaderboards, "Read Your Friend" guessing, AI roast verdicts, payments, ads. Record ideas in `docs/BACKLOG.md` instead of building them.
