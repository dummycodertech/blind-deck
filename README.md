# Blind Deck (Party Game Hub)

Mobile-first blind-draft party games where players commit to each card without seeing what comes next, with no undo. Playable solo, on one phone (Pass & Play), via Daily Deck (`Asia/Kolkata`), or in live multiplayer rooms (up to 8 players).

Source of truth: [docs/SPEC.md](docs/SPEC.md).

## Modes

- `/play/keep-cut` — Keep 5 / Cut 5
- `/play/attack-defend` — Attack / Defend
- `/play/top-5` and `/play/top-10` — Blind Top 5 / Top 10
- `/play/tier-list-classic` and `/play/tier-list-capped` — Blind Tier List
- `/play/auction` — Blind $20 Auction (open raising or sealed secret, solo vs AI or rooms)
- `/play/briefcase` — Pick A Case (slot blueprint)
- `/play/budget` — Budget Builder (slot blueprint)
- `/daily` — Daily Deck (deterministic `Asia/Kolkata` date seed, persisted per pick)
- `/pass-and-play` — 2 to 4 players on one phone
- `/create` — Private Custom Pack builder (Entity Pool & Slot Blueprint, JSON export/import, `#pack=` share links, room upload, and optional server-side AI pack generator)

## Architecture

- `src/engine/` — Pure deterministic game engines, PRNG, and deck sampler (zero DOM, React, network, `Date.now`, `Math.random`, or `setTimeout`).
- `src/room-core/` — Pure, host-agnostic multiplayer room state machine and leak-free player views.
- `src/adapters/host/` — Shared room hosting orchestration (alarms, deck loading, message routing).
- `src/adapters/local/` — Dev-only BroadcastChannel adapter.
- `adapters/node/` — Production Node 24 HTTP + WebSocket room server and AI pack generator API (`POST /api/rooms`, `POST /api/generate-pack`, `POST /api/report-pack`, `GET /health`).
- `public/packs/` — 12 curated packs + `index.json`, validated at build time by `scripts/validate-packs.ts`.

Hosting is **Option B (free tiers only)**: Vercel serves the static SPA (`vercel.json` SPA rewrite fallback) and Render runs `adapters/node`.

## Requirements

- Node.js `24.x` (pinned in `package.json` `engines`)
- npm

## Local Development

Install dependencies:

```powershell
npm install
```

Run solo app only (room UI hidden unless `VITE_ROOM_SERVER_URL` is set):

```powershell
npm run dev
```

Run the room server locally plus Vite (for LAN testing on phones):

```powershell
# Terminal 1: room/API server (replace origin with your LAN Vite URL as needed)
$env:NODE_ENV="development"
$env:ALLOWED_ORIGINS="http://localhost:5173,http://192.168.1.10:5173"
npm run room-server

# Terminal 2: Vite dev server pointed at the room server
$env:VITE_ROOM_SERVER_URL="http://192.168.1.10:8787"
npm run dev -- --host
```

For dev-only single-browser BroadcastChannel rooms without running the Node server, append `?transport=local` or set `VITE_ROOM_TRANSPORT=local`.

## Verification Commands

```powershell
npm run typecheck
npm run test:coverage
npm run validate:packs
npm run build
```

Coverage thresholds (`vite.config.ts`) require at least `90%` line coverage on `src/engine/**`, `src/room-core/**`, and `src/adapters/host/**`.

## Environment Variables

Copy `.env.example` for local reference. Never commit `.env` files or real API keys.

### Client (Vercel)

| Variable | Required | Purpose |
| --- | --- | --- |
| `VITE_ROOM_SERVER_URL` | Yes for rooms & AI UI | HTTPS URL of the Render room/API server (for example `https://blind-deck-rooms.onrender.com`). Leave blank to hide room and AI entry points. |
| `VITE_ROOM_TRANSPORT` | Dev only | Set to `local` in local dev for BroadcastChannel rooms. Ignored in production builds. |

Never put `LLM_*`, `UPSTASH_*`, or server secrets in Vercel client environment variables.

### Server (Render)

| Variable | Required | Purpose |
| --- | --- | --- |
| `NODE_VERSION` | Yes (`24`) | Ensures Render runs Node 24 for native TS execution. |
| `NODE_ENV` | Yes (`production`) | Enables fail-closed Origin and persistent-store guards. |
| `PORT` | Injected by Render | Single port shared by HTTP endpoints and `/ws` upgrades (defaults to `8787` locally). |
| `HOST` | Optional (`0.0.0.0`) | Bind address. |
| `ALLOWED_ORIGINS` | Yes in production | Comma-separated exact origins allowed for CORS and WebSocket upgrades (no trailing slash). |
| `TRUST_PROXY` | Yes on Render (`1`) | Reads `CF-Connecting-IP` or rightmost `X-Forwarded-For` hop behind Render's proxy. |
| `LLM_PROVIDER` | Optional | `gemini` or `openai_compatible`. Leave unset to keep AI generation disabled (`503`). |
| `LLM_MODEL` | With `LLM_PROVIDER` | Free-tier model identifier. |
| `LLM_API_KEY` | With `LLM_PROVIDER` | Free-tier server-side API key (never committed or sent to clients). |
| `LLM_BASE_URL` | Optional | Required for `openai_compatible` endpoints (for example Groq, OpenRouter, or local Ollama). |
| `LLM_GLOBAL_DAILY_CAP` | Optional (`100`) | Global UTC daily cap across all IPs. Per-IP cap is `5/day`. |
| `UPSTASH_REDIS_REST_URL` | Required when `LLM_API_KEY` is set in prod | HTTPS Upstash Redis REST URL for persistent AI cache and daily counters. |
| `UPSTASH_REDIS_REST_TOKEN` | Required when `LLM_API_KEY` is set in prod | Upstash Redis REST bearer token. |

## Deployment Steps (Free Tiers Only)

### 1. Push Repository to GitHub

Render deploys from a connected git remote. Create a repository on GitHub, add it as `origin`, and push `master` (verify no `.env` or secret files are staged).

### 2. Create Upstash Redis Database (Required Before Enabling AI in Production)

No payment card is required for the Upstash Redis free tier.

1. Create a free Redis database in Upstash.
2. Copy `UPSTASH_REDIS_REST_URL` (must start with `https://`) and `UPSTASH_REDIS_REST_TOKEN`.

### 3. Deploy `adapters/node` on Render

1. In Render, choose **New -> Blueprint** and select this repository (uses `render.yaml`), or create a **Web Service** on the **Free** plan with:
   - Runtime: `Node` (`NODE_VERSION=24`)
   - Build command: `npm ci && npm run validate:packs`
   - Start command: `npm run room-server`
   - Health check path: `/health`
2. Set `ALLOWED_ORIGINS` to your exact Vercel production domain (for example `https://your-app.vercel.app`, no trailing slash).
3. If enabling AI packs, set `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, `LLM_PROVIDER`, `LLM_MODEL`, `LLM_API_KEY` (and `LLM_BASE_URL` if using `openai_compatible`). The server intentionally fails closed in production if `LLM_API_KEY` is set without Upstash credentials.
4. Deploy and open `https://YOUR-RENDER-URL/health`. Expect:
   - `{"ok":true,"rooms":0,"persistentStore":true}` when Upstash is configured, or `persistentStore:false` when AI is disabled.

Note: Render's free tier spins down after ~15 minutes of inactivity and may take 30 to 50 seconds to wake on the next request. The client pings `/health` on page load and shows a non-blocking `"Waking server..."` status without blocking solo play. A restart ends live rooms.

### 4. Wire and Deploy Vercel Static App

1. In Vercel project settings (**Environment Variables -> Production**), set:
   - `VITE_ROOM_SERVER_URL=https://YOUR-RENDER-URL`
2. Confirm `vercel.json` is intact (`/(.*)` rewritten to `/index.html`).
3. Redeploy from local PowerShell:

```powershell
npx vercel --prod
```

## Phase 7 Live Verification Checklist

- Confirm `GET https://YOUR-RENDER-URL/health` returns `200` with `ok: true`.
- Verify client IP extraction behind Render's proxy (`TRUST_PROXY=1`): confirm rate limiting tracks distinct client IPs accurately and check whether `CF-Connecting-IP` or rightmost `X-Forwarded-For` is present on Render.
- Play one complete room game over **two separate networks** (for example Phone A on mobile data, Phone B on a different carrier or Wi-Fi).
- Confirm cold-start `"Waking server..."` recovery after idle spin-down.
- If AI generation is enabled: generate a pack, restart the Render service, request the same topic again, and confirm `cached: true` and that daily counters persisted in Upstash.
- Run Lighthouse (mobile preset) against the live Vercel production URL (`/` and one solo route) and confirm **Performance >= 85**.
- Confirm no `.env`, API key, or token is tracked in git or present in `dist/`.
