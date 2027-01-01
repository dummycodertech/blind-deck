# Phase 5 Implementation Plan: Private Creative Mode (`/create`)

Source of truth: `docs/SPEC.md` (sections 4, 7.3, 7.5, 8, 9, 10, 12, and 14).
Hosting decision in effect: Option B (Vercel static app + Render `adapters/node`). `RoomCore` stays completely host-agnostic.

**Guardrails:**
- Do NOT run `npx vercel --prod` during Phase 5 without explicit user approval.
- Do NOT set up Render yet.
- Do NOT install packages or write Phase 5 code until this plan and its resolutions are approved.
- Create or edit one file at a time. Write each module's test right after the module, run it, and commit after each checkpoint.
- `src/engine/`, `src/room-core/`, and `src/protocol/` remain pure (no React, DOM, network, `Date.now`, `Math.random`, or `setTimeout`).
- `src/engine/**`, `src/room-core/**`, and `src/adapters/host/**` remain >= 90% line coverage.
- Treat all custom pack text as untrusted. Never use `dangerouslySetInnerHTML`.
- No emojis anywhere.

## Scope

In scope:
- Dependency: `lz-string@1.5.0` (verified on npm registry) + `@types/lz-string@1.5.0`
- Pure custom pack storage, validation, JSON export/import, and `#pack=` share-link encode/decode module (`src/lib/customPacks.ts`)
  - Versioned `localStorage` key (`blind-deck:custom-packs:v1`) wrapped in `try/catch`
  - Decoded JSON UTF-8 cap: `60 KB` (`61_440` bytes) so valid packs fit cleanly inside the `64 KB` room WebSocket envelope
  - Share URL warning when total URL length exceeds `8_000` characters, offering JSON export instead
  - Strict zod validation using `PackSchema` (forcing `source: "private_custom"`, checking `10-100` items for `entity_pool`, `4-5` slots with `6-10` options and costs `1-5` for `slot_blueprint`, unique IDs, safe Wikimedia-only image URLs)
  - Rejects `powerScore` on `taste` packs (enforced by `PackSchema`) and checks `powerScore` on every option of `objective` blueprint packs via a shared helper
- `/create` route (`src/lib/router.ts`) and builder UI (`src/components/CreatePackView.tsx`):
  - Entity Pool builder: metadata, bulk-paste one item per line, one-tap tier (`1..5`) and trap (`sabotage`) toggles, subtitle/delete, live zod validation summary
  - Slot Blueprint builder: metadata (`defaultBudget`, `basis`), 4-5 slots with 6-10 options each, cost `1..5` (plus `powerScore` `1..5` when `basis === "objective"`), trap toggle, live validation summary
  - Saved packs drawer: save/load/duplicate/delete in `localStorage`, Export JSON download, Import JSON file or paste
  - Share link generator (`#pack=...` using `compressToEncodedURIComponent`) with plain-HTTP selectable-input fallback and >8,000-char warning
  - Import `#pack=` automatically when opening `/create#pack=...` (validates size <= 60 KB + zod before previewing/saving)
  - Instant "Play Solo" button that passes the custom pack directly (no server needed) or "Upload to Room" inside `RoomLobby`
- `uploadPack` support in `RoomCore`, `RoomHost`, `roomStore`, and `RoomLobby`:
  - `RoomState.customPack?: Pack | null` (lives ONLY in that room's state, deleted with the room on `deleteRoom`, never persisted globally to disk or other rooms)
  - `RoomCore` enforces host-only, `lobby`-only, zod validation, 60 KB decoded JSON cap, and sets `state.customPack` + switches room config (`packSlug`, `packTitle`, `packVersion`, `packBasis`, and matching compatible mode if needed)
  - `RoomHost` intercepts `uploadPack`, validates byte cap + zod (`source: "private_custom"` enforced or accepted per Resolution #2), passes validated pack to `RoomCore`, and loads `state.customPack` on `configure`/`start` instead of fetching from disk/network
  - `RoomLobby`: host can pick any saved custom pack from `localStorage` or import a JSON file / `#pack=` link and send `uploadPack` over WebSocket/local transport; room displays an `"Untrusted Custom Pack"` / `"Private Custom"` badge to all guests
- Hub entry point: add **Create Custom Pack (`/create`)** button in `HomeView.tsx`
- Phase 5 Gate proof test: end-to-end automated test proving a custom pack survives JSON export -> JSON import -> `#pack=` share link encode/decode -> `RoomHost` `uploadPack` -> full room game -> `deleteRoom` removes it

Out of scope for Phase 5:
- AI pack generator (`POST /api/generate-pack`, Phase 6)
- Render deployment config (Phase 7)
- Public pack gallery (explicitly Not in v1, SPEC section 15)
- Visual revamp (`docs/BACKLOG.md`)

## File Creation Order and Commit Checkpoints

### Stage 1: `lz-string` and Pure Custom Pack Library
1. Install `lz-string@1.5.0` and `@types/lz-string@1.5.0` (commit `package.json` and `package-lock.json`).
2. `src/lib/customPacks.ts` — Pure helpers:
   - Constants: `CUSTOM_PACKS_STORAGE_KEY = "blind-deck:custom-packs:v1"`, `MAX_CUSTOM_PACK_BYTES = 61_440` (60 KB UTF-8), `WARN_SHARE_URL_CHARS = 8_000`.
   - `slugifyIdentifier(raw: string): string` (lowercase, `[a-z0-9_-]`, max 64 chars, unique disambiguation helper).
   - `parseBulkLinesToItems(rawText: string, existingIds: readonly string[]): EntityItem[]` (one item per line, trims, skips blanks, generates unique IDs, default `tier: 3`, `tags: []`).
   - `validateCustomPack(candidate: unknown): { ok: true; pack: Pack; byteLength: number } | { ok: false; errors: string[] }` (UTF-8 <= 60 KB, `PackSchema`, rejects non-`private_custom`? See Resolution #2, checks `powerScore` on objective blueprints).
   - `exportPackJson(pack: Pack): string` and `importPackJson(raw: string)`.
   - `encodePackShareHash(pack: Pack, origin?: string): { ok: true; url: string; hash: string; exceedsWarning: boolean } | { ok: false; errors: string[] }` using `compressToEncodedURIComponent`.
   - `decodePackShareHash(hash: string): { ok: true; pack: Pack } | { ok: false; errors: string[] }` using `decompressFromEncodedURIComponent`, checking decoded UTF-8 byte length BEFORE `JSON.parse` (guard against decompression bombs!).
   - `loadSavedCustomPacks()` / `saveCustomPacks()` wrapping `localStorage` in `try/catch` with zod filtering per entry.
3. `src/lib/__tests__/customPacks.test.ts` — Tests bulk parse, slug uniqueness, UTF-8 60 KB cap (including multi-byte characters and decompression-bomb rejection), 8,000-char warning, JSON export -> import round-trip, `#pack=` share link round-trip, invalid URL/image/XSS-string safety (treated as plain data), and `localStorage` failure fallback.
   - Commit: `Add lz-string and custom pack validation, storage, and share link helpers`

### Stage 2: RoomCore and RoomHost `uploadPack` Integration
4. `src/room-core/types.ts` (targeted edit) — Add `customPack?: Pack | null` to `RoomState`, `{ type: "uploadPack"; playerId: string; pack: Pack }` to `RoomEvent`, and `isCustomPack?: boolean` to `RoomConfig` / `RoomViewBase` so guests see a clear `"Custom Pack"` badge.
5. `src/room-core/roomCore.ts` (targeted edit) — Handle `event.type === "uploadPack"` (host-only, lobby-only, sets `next.customPack`, updates `config` to pack metadata + `isCustomPack: true`, switches `mode` only if incompatible with uploaded pack's `modeType`). Clear `next.customPack = null` on `deleteRoom` (and clear `customPack` if host configures back to a curated `packSlug`!).
6. `src/room-core/__tests__/customPackRoom.test.ts` — Tests host-only/lobby-only guards, switching from curated -> custom -> curated, switching mode cleanly when uploading a blueprint pack while in `keep_cut`, and proving `deleteRoom` clears `customPack` from state.
   - Commit: `Support private custom packs in RoomCore`
7. `src/adapters/host/roomHost.ts` & `src/adapters/host/__tests__/roomHost.test.ts` (targeted edits) — Handle `message.type === "uploadPack"` (replacing Phase 2 stub!): validate decoded JSON UTF-8 `<= 61_440` bytes + `PackSchema` (forcing `source: "private_custom"` check), send to `roomReduce`. In `start`, if `state.config.isCustomPack === true && state.customPack != null`, sample directly from `state.customPack` without calling `loadPackAny`! Also add end-to-end test: export -> import -> `#pack=` -> `RoomHost` `uploadPack` -> full game -> `deleteRoom`!
   - Verify: `npm run test:coverage` (`src/room-core/**`, `src/adapters/host/**`, `src/engine/**` all >= 90%).
   - Commit: `Enable validated uploadPack in RoomHost with room-scoped lifetime`

### Stage 3: `/create` Builder UI, Share Link Hydration, and Room Upload UI
8. `src/lib/router.ts` & `src/lib/__tests__/router.test.ts` (targeted edits) — Add `{ name: "create" }` route for `/create`.
9. `src/components/CreatePackView.tsx` — Mobile-first `/create` builder:
   - Mode type tabs (`Entity Pool` / `Slot Blueprint`)
   - Saved custom packs list (Load / Delete / New)
   - Entity Pool editor: bulk paste textarea + `"Add Lines"`, per-item name/subtitle, 1-tap `T1..T5` tier buttons, 1-tap `TRAP` toggle, remove button
   - Slot Blueprint editor: `defaultBudget`, `basis` (`taste` / `objective`), 4-5 slots with 6-10 options, `cost` 1-5 buttons, optional `powerScore` 1-5 (objective only), `TRAP` toggle
   - Live zod validation error list (no silent drops)
   - Actions: `Save Locally`, `Export JSON`, `Import JSON` (file input + paste fallback), `Share Link` (`#pack=` with selectable field + >8,000-char warning pointing to Export JSON), and `Play Solo` (in-memory launch into Keep/Cut or Budget/Briefcase via custom pack state — no server!)
   - Reads `window.location.hash` for `#pack=...` on mount and loads validated preview
10. `src/store/roomStore.ts`, `src/components/RoomLobby.tsx`, `src/components/HomeView.tsx`, `src/App.tsx` (targeted edits):
    - `roomStore.uploadCustomPack(pack)` sends `{ type: "uploadPack", pack }`
    - `RoomLobby`: host section `"Upload Private Pack"` (choose saved custom pack or import JSON file); shows `"Private Custom Pack"` badge when `view.config.isCustomPack === true`
    - `HomeView`: add **Create Custom Pack** button navigating to `/create` (always visible; Private Rooms stay gated by `VITE_ROOM_SERVER_URL`)
    - `App.tsx`: wire `/create` to `<CreatePackView />`, and support launching a custom pack solo from `/create` without fetching `/packs/*.json`
    - Verify: `npm run typecheck`, `npm run test:coverage`, `npm run build`, plus static purity / emoji / `any` / `dangerouslySetInnerHTML` audit.
    - Commit: `Add /create builder, #pack= links, and room custom pack upload UI`

## Spec Gaps and Proposed Resolutions for Phase 5

1. **Decoded size check against decompression bombs (10 & 7.5):** Measure UTF-8 byte length of the string returned by `decompressFromEncodedURIComponent` BEFORE calling `JSON.parse`, rejecting anything `> 61_440` bytes (`60 KB`).
2. **`source` field on imported/uploaded packs (4 & 10):** Any pack saved, shared via `#pack=`, or uploaded via `uploadPack` is normalized to `source: "private_custom"` (so users can even export/edit a curated pack or upload a private pack with 10-100 items without failing curated tier minimums).
3. **Mode switching on `uploadPack` (7.3 & 10):** If the room is currently on `keep_cut` and the host uploads a `slot_blueprint` pack, `RoomCore` automatically switches `config.mode` to `briefcase` (or first compatible mode of the uploaded pack), preventing an invalid `mode`/`modeType` combo.
4. **Playing a custom pack solo from `/create` (10):** Support a lightweight `onPlayCustomPack(pack)` path in `App.tsx` that passes the in-memory `EntityPoolPack` / `SlotBlueprintPack` straight into Keep/Cut (or `BudgetSoloView` / `BriefcaseSoloView` via optional `initialCustomPack` prop — actually even simpler: pass an optional `customPack` prop to `KeepCutGame` / `BudgetSoloView` / `BriefcaseSoloView` or mount a tiny `CustomPackSoloRunner` so zero extra changes touch working solo views!).
5. **Custom pack share link route (10):** Generate `/create#pack=<encoded>` so recipients open directly in `/create`, inspect the validated preview (untrusted text rendered strictly as text nodes, never `dangerouslySetInnerHTML`), save it locally, play solo, or upload it to a room.
6. **Note on `RoomHost` `uploadPack` rate/size limit (7.5):** `MAX_MESSAGE_BYTES` is already `65_536` (64 KB), giving ~4 KB envelope headroom over the 60 KB custom pack JSON cap.

## Phase 5 Gate Verification Checklist

- `lz-string@1.5.0` and `@types/lz-string@1.5.0` installed and lockfile committed.
- Custom pack survives: Export JSON -> Import JSON -> `#pack=` share link -> `RoomHost` `uploadPack` -> full room game -> `deleteRoom` deletes it.
- 60 KB UTF-8 cap enforced on both `uploadPack` and `#pack=` decode (including multi-byte characters).
- Zero `dangerouslySetInnerHTML` anywhere in `src/`.
- `src/engine/**`, `src/room-core/**`, and `src/adapters/host/**` all >= 90% line coverage.
- `npm run typecheck`, `npm run test:coverage`, and `npm run build` all pass.
- Stop at Phase 5 Gate before Phase 6 (AI pack generator) or any Vercel deploy.
