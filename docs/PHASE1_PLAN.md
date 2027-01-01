# Phase 1 Implementation Plan: Vertical Slice

Source of truth: `docs/SPEC.md` (sections 2, 3, 4, 5, 6.2, 8, 9, 12, 14).

## Scope

In scope:
- Project setup (Vite, React, TypeScript strict, Tailwind CSS, Motion, Zustand, zod, Vitest, fast-check, `@vitest/coverage-v8`, `@fontsource` fonts for Bricolage Grotesque, Instrument Sans, JetBrains Mono)
- Schemas (`src/schemas/pack.ts`) for `EntityPoolPack`, `SlotBlueprintPack`, and `PackIndex`
- Pure seeded RNG (`src/engine/rng.ts`) and entity deck sampler (`src/engine/sampler.ts`)
- Pure `twoBucket` engine (`src/engine/twoBucket.ts`) configured for Keep 5 / Cut 5
- Three curated `basis: "taste"` packs (`ipl-legends`, `anime-fighters`, `fast-food`), `public/packs/index.json`, and `scripts/validate-packs.ts`
- Solo Keep/Cut web UI with typographic monogram cards only, minimal History API router, shareable seed links (`/play/keep-cut?pack=<slug>&v=<version>&seed=<seed>`), Web Audio synthesized cues (off by default), and Canvas 2D share card + plain-text `K/C` sequence
- Static preview deploy proposal on a free HTTPS host with SPA fallback at the end of Phase 1 (wait for host approval; room hosting remains undecided until Phase 7)

Out of scope for Phase 1:
- `room-core`, local/node adapters, lobby, pass-and-play, Daily Deck
- `auction`, `cappedPlacement`, `briefcase`, `budget`, Attack/Defend mode config, blueprint sampling
- Live Wikipedia REST image lookups
- `lz-string`, `/create` creative mode, AI pack generator
- Final room-host deployment config

## Workflow Rules

1. Query the npm registry for current stable versions before installing; commit `package-lock.json`.
2. Create or edit one file at a time.
3. Write each module's test immediately after the module, and run it before moving to the next file.
4. Store golden values as reviewed literals. Never update a golden value or snapshot just to pass a test.
5. Commit after each module (and its test) passes.
6. Keep `src/engine/` and `src/schemas/` pure (no React, DOM, network, `Date.now`, `Math.random`, or `setTimeout`).
7. Never expose `tier`, `sabotage`, or `powerScore` in `view()` during active play; reveal them only when `isOver(state) === true` / `summary()`.
8. No emojis anywhere in code, comments, UI copy, commit messages, or logs.

## Dependencies to Verify Against npm Registry

- Runtime: `react`, `react-dom`, `motion`, `zustand`, `zod`, `@fontsource/bricolage-grotesque`, `@fontsource/instrument-sans`, `@fontsource/jetbrains-mono`
- Dev: `vite`, `@vitejs/plugin-react`, `typescript`, `tailwindcss`, `@tailwindcss/vite`, `vitest`, `@vitest/coverage-v8`, `fast-check`, `@types/react`, `@types/react-dom`, `@types/node` (plus `tsx` only if Node 24 native TS execution cannot run `scripts/validate-packs.ts` directly with zod imports)

## Creation Order, Pairing, and Commit Checkpoints

### Bootstrap and docs
1. `.gitignore` — Ignores `node_modules`, `dist`, `coverage`, `.env*` (keeping `.env.example`), OS/editor files.
   - Commit: `Initialize repository with docs and gitignore`

### Project configuration
2. `package.json` — Scripts (`dev`, `build` = `validate:packs` + `tsc -b` + `vite build`, `typecheck`, `test`, `test:coverage`, `validate:packs`) and verified dependencies (generates `package-lock.json` on `npm install`).
3. `tsconfig.json` — Strict TypeScript project root (`strict: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, `noImplicitAny: true`).
4. `tsconfig.app.json` — Compiler config covering `src` and `scripts`.
5. `vite.config.ts` — React and Tailwind Vite plugins; Vitest config with `v8` coverage and `lines: 90` threshold on `src/engine/**`.
6. `index.html` — Mobile viewport (`width=device-width, initial-scale=1`), dark `#121214` background, title, `#root`.
7. `src/index.css` — `@fontsource` imports, `@import "tailwindcss"`, `@theme` section 8 palette/font tokens, tabular numerals, focus-visible ring, reduced-motion defaults.
   - Verify: `npm run typecheck` succeeds (after shell entry exists or at `main.tsx`).
   - Commit: `Set up Vite, TypeScript strict, Tailwind, and Vitest`

### Module: Pack Schemas
8. `src/schemas/pack.ts` — Pure zod schemas and inferred types for `Level`, `PackBase`, `EntityItem`, `EntityPoolPack`, `SlotOption`, `BlueprintSlot`, `SlotBlueprintPack`, and `PackIndex`. Enforces ID/slug format, `version >= 1`, unique IDs via `.superRefine`, exact `upload.wikimedia.org` HTTPS hostname check, string max lengths, `tags: string[]` (empty allowed), `powerScore` only when `basis === "objective"`, `curated`/`ai_cached` vs `private_custom` item bounds, and `defaultBudget` positive integer.
9. `src/schemas/__tests__/pack.test.ts` — Tests valid/invalid entity and blueprint packs, exact Wikimedia hostname spoofing rejection, `powerScore` rejection on `taste` packs, duplicate IDs, max lengths, and `PackIndex` validation.
   - Verify: run `pack.test.ts` before next file.
   - Commit: `Add pack zod schemas and tests`

### Module: Engine Types
10. `src/engine/types.ts` — Pure core types: `Rng`, `EngineError`, `Result<S>`, `Engine`, `DeckSize` (`5 | 8 | 10 | 12 | 15`), `TwoBucketConfig`, `TwoBucketItem`, `TwoBucketState`, `TwoBucketAction`, `TwoBucketView`, `TwoBucketSummary`, and `KEEP_CUT_CONFIG`.
    - Commit: `Add engine contract and two-bucket types`

### Module: Seeded RNG
11. `src/engine/rng.ts` — Pure `cyrb128` (first 32-bit word `h1 >>> 0`) into `mulberry32`, `buildSeedString(packId, version, mode, seed)`, and non-mutating Fisher-Yates `shuffle`.
12. `src/engine/__tests__/rng.test.ts` — Tests determinism, `[0, 1)` bounds, non-mutating shuffle, permutation coverage, and reviewed literal golden values for `cyrb128` and `mulberry32`.
    - Verify: run `rng.test.ts` before next file.
    - Commit: `Add seeded PRNG and golden determinism tests`

### Module: Entity Deck Sampler
13. `src/engine/sampler.ts` — Pure `sampleEntityDeck(pack, size, mode, seed)`: validates supported deck sizes (`5 | 8 | 10 | 12 | 15`) and minimum pool size, sorts items by `id`, partitions disjointly (`sabotage === true` into trap pool regardless of tier; remaining items grouped by tier 5..1), draws elite count from section 5.1 table, fills traps (with tier 1 then nearest-tier tie-lower fallback), computes remainder `ceil(r/2)` tier 4 / `floor(r/2)` tier 3, applies nearest-tier shortfall (tie lower), fills any remaining shortfall with unused traps if non-trap items run out (late-trap rule applies only to the table's trap count), prevents duplicates, and places table traps in `twoBucket` with `0.7` probability in `[ceil(size * 0.6), size)` (falling back to the other zone if full) and uniform shuffle for other modes.
14. `src/engine/__tests__/sampler.test.ts` — Tests all 5 deck sizes (5, 8, 10, 12, 15), no duplicates, disjoint trap pool, trap fallback to tier 1 and nearest tier, shortfall tie-break to lower tier, trap-heavy custom pack fallback (10 items with 4 traps), JSON order invariance, invalid size / insufficient items errors, reviewed literal golden deck IDs, and 5,000-seed statistical test verifying `twoBucket` late-trap rate is `0.70 +/- 0.03` (and non-`twoBucket` is uniform).
    - Verify: run `sampler.test.ts` before next file.
    - Commit: `Add entity deck sampler and statistical tests`

### Module: Two-Bucket Engine
15. `src/engine/twoBucket.ts` — Pure `twoBucketEngine` implementing `Engine`: `init`, `reduce`, `legalActions`, `autoAction`, `view`, `isOver`, `summary`. Action-driven forced moves (`place` accepts only non-full bucket and rejects full bucket), exact banners (`FORCED KEEP` / `AUTO-CUT: MISSED`), config-driven labels so Attack/Defend reuses it unchanged in Phase 4. `view()` omits all future items and strips `tier` and `sabotage` until `isOver(state) === true`. `summary()` returns the 5 kept, 5 missed, and `K/C` choice sequence.
16. `src/engine/__tests__/twoBucket.test.ts` — Exhaustive test of all 252 (10-choose-5) distinct binary paths asserting exact 5/5 outcome and forced banners; immutability/no-undo; bad actions returning `{ ok: false }` without throwing; `legalActions`; deterministic `autoAction`; `isOver` and `summary`; serialized mid-game `view()` leak test asserting zero future item IDs and zero `tier`, `sabotage`, or `powerScore` keys.
    - Verify: run `twoBucket.test.ts` and check `src/engine` line coverage >= 90%.
    - Commit: `Add two-bucket engine and exhaustive tests`

### Module: Pack Validator and Curated Packs
17. `scripts/validate-packs.ts` — Validates `public/packs/index.json` and every `<slug>.json` against zod schemas, checks `curated` item range (30-50), tier minimums excluding `sabotage` (`tier 5 >= 6, tier 4 >= 8, tier 3 >= 8, tier 2 >= 4, traps >= 4`), unique IDs, and exact parity between `index.json` and pack files. Exits non-zero on failure.
18. `scripts/__tests__/validate-packs.test.ts` — Tests validator rejection (bad count, tier shortfall, duplicate ID, non-Wikimedia image, `powerScore` on taste pack, `index.json` mismatch) and acceptance of valid fixtures.
    - Verify: run `validate-packs.test.ts` before creating packs.
    - Commit: `Add pack validator script and tests`
19. `public/packs/ipl-legends.json` — 32-36 curated `basis: "taste"` items, neutral role/era subtitles with no invented stats, >= 4 invented comedy traps (`tier: 1, sabotage: true`). Flag questionable items for human review.
20. `public/packs/anime-fighters.json` — 32-36 curated `basis: "taste"` items, arguable middle tiers, >= 4 invented comedy traps.
21. `public/packs/fast-food.json` — 32-36 curated `basis: "taste"` items, arguable middle tiers, >= 4 invented comedy traps.
22. `public/packs/index.json` — Exact index metadata for the 3 Phase 1 packs.
    - Verify: run `npm run validate:packs` and re-run `validate-packs.test.ts`.
    - Commit: `Add three curated Phase 1 packs and index`

### Module: Seed Links and Pack Loader
23. `src/lib/seed.ts` — `generateSeed()` using `crypto.getRandomValues` with `byte & 31` over the 32-symbol alphabet (8 chars), plus `parseKeepCutUrl()` and `buildKeepCutUrl()` for `/play/keep-cut?pack=<slug>&v=<version>&seed=<seed>`.
24. `src/lib/__tests__/seed.test.ts` — Tests seed charset/length, URL parsing/building round-trip, and identical deck derivation across two simulated devices (including version mismatch flag).
    - Verify: run `seed.test.ts` before next file.
    - Commit: `Add seed link utilities and tests`
25. `src/lib/packs.ts` — On-demand loader for `/packs/index.json` and `/packs/<slug>.json`, validated with zod, cached in memory.
26. `src/lib/__tests__/packs.test.ts` — Tests fetch validation, invalid payload rejection, and in-memory caching.
    - Verify: run `packs.test.ts` before next file.
    - Commit: `Add zod-validated pack loader and tests`

### Module: Sound, Share Card, and Router
27. `src/lib/sound.ts` — Synthesized Web Audio cues (flip, lock, forced), off by default, lazy `AudioContext`, zero audio files, safe `vibrate()` wrapper.
28. `src/lib/shareCard.ts` — Plain-text formatter (pack title, seed, `K C ...` sequence, share link, zero emojis) and Canvas 2D PNG renderer (1080x1350 card after `document.fonts.ready`, `try/catch` around `canvas.toBlob()`, download fallback, optional `navigator.share` file sharing).
29. `src/lib/__tests__/shareCard.test.ts` — Tests plain-text format, `K/C` sequence accuracy, seed link inclusion, and zero emojis.
    - Verify: run `shareCard.test.ts` before next file.
    - Commit: `Add sound cues and Canvas 2D share card formatter`
30. `src/lib/router.ts` — Minimal History API router helpers for `/` and `/play/keep-cut` with query parameters.
31. `src/lib/__tests__/router.test.ts` — Tests route parsing, unknown route handling, and query string extraction.
    - Verify: run `router.test.ts` before next file.
    - Commit: `Add minimal History API router and tests`

### Module: App State
32. `src/store/gameStore.ts` — Zustand store holding sound toggle, pack index, active `twoBucket` game state, pack version mismatch warning, and errors. Calls pure `sampleEntityDeck` and `twoBucketEngine`.
    - Commit: `Add Zustand game session store`

### UI Components (Mobile-first 360x640, >= 48 px targets, no scroll on decision screen)
33. `src/components/MonogramCard.tsx` — Typographic monogram card (`#F4F1EA` surface, `#151515` text, deterministic accent bar from section 8 palette; no purple/indigo, no glassmorphism).
34. `src/components/SoundToggle.tsx` — Accessible sound toggle button (off by default).
35. `src/components/ShareCardModal.tsx` — Preview Canvas 2D card, Save PNG, Share (when supported), Copy Link (with selectable text field fallback for plain HTTP), Copy Text.
36. `src/components/HomeView.tsx` — Hub screen listing Keep 5 / Cut 5 and the 3 Phase 1 packs from `index.json`.
37. `src/components/KeepCutGame.tsx` — No-scroll 360x640 decision screen: progress `n/10`, `KEEP n/5` and `CUT n/5` counters, 350 ms Motion card flip, forced banner (`FORCED KEEP` / `AUTO-CUT: MISSED`) with single thumb-reach button to confirm/flip forced cards, >= 48 px buttons, keyboard support (`ArrowLeft`/`C`, `ArrowRight`/`K`, `Enter`/`Space` on forced flip), `aria-live` announcer.
38. `src/components/KeepCutResults.tsx` — End card: 5 kept, 5 missed (revealing traps/missed regrets cleanly), `K/C` sequence, Play Again (new seed), Replay Same Seed, Share Card, Home.
39. `src/App.tsx` — Wraps `<MotionConfig reducedMotion="user">`, connects router, loads pack directly on seed-link navigation, displays version mismatch warning and error states.
40. `src/main.tsx` — Mounts React root.
    - Verify: `npm run test:coverage`, `npm run typecheck`, `npm run build` all pass cleanly.
    - Commit: `Add Keep/Cut solo UI and app shell`

### Static Preview Deploy (End of Phase 1)
- Propose a free HTTPS static host with SPA fallback (e.g., Cloudflare Pages / Workers Static Assets or Vercel Hobby — noting room hosting remains undecided until Phase 7) and wait for user approval before adding any host-specific config or deploying.

## Gate Verification Checklist

| Gate requirement | Proof |
|---|---|
| Determinism and golden literals | `rng.test.ts` + `sampler.test.ts` (reviewed literal golden values + JSON order invariance) |
| Section 5.1 curve, trap fallback, and 0.70 late-trap rate | `sampler.test.ts` (5 sizes, trap-heavy 10-item/4-trap test, 5,000-seed rate within `0.70 +/- 0.03`) |
| Exact 5/5 on every path, finality, no leaks | `twoBucket.test.ts` (all 252 paths + bad-input errors + serialized `view()` leak test) |
| Same seed link gives same deck on two devices | `seed.test.ts` + manual check on two browsers/phones via preview URL |
| Valid 3 curated packs and `index.json` parity | `scripts/validate-packs.ts` (wired into `npm run build`) + `validate-packs.test.ts` |
| Share card PNG and plain text | `shareCard.test.ts` + manual PNG export/share check |
| >= 90% line coverage on `src/engine` | `npm run test:coverage` with Vitest `lines: 90` threshold |
| Typecheck and production build clean | `npm run typecheck` + `npm run build` |
| Playable on 360 px phone, round < 90 s | Layout check at 360x640 (no scroll, >= 48 px targets, <= 600 ms non-reveal lock) + manual phone playtest |
| Static preview deploy with SPA fallback | Proposed at end of Phase 1 and deployed only after host approval |
| Human playtest (5 friends, >= 3/5 want another) | User runs playtest before Phase 2; agent stops at Phase 1 gate |
