# Cloudflare Workers Free migration — status

Branch: `feature/cloudflare-workers-free-migration`
Last updated: 2026-12-05

## Architecture

```
wrangler.jsonc
├── worker/          API Worker (esbuild bundle, nodejs_compat)
│   ├── index.ts     routing, security headers, cookie handling
│   ├── api/         ported Next route handlers + Workers-native endpoints
│   └── shims/       next/server, next/headers, next/cache, server-only
└── web-dist/        Vite SPA (React 19 + react-router) — static assets
```

The 152 UI components and 34 of the original 40 route handlers are reused
unchanged through `next/*` shims. That is deliberate: the browser and the API
contract are byte-for-byte what the Next.js app produced, which is why the UI
comparison is meaningful at all.

## Completed and verified

| Area | Evidence |
| --- | --- |
| Worker boots + SPA deep links | `/`, `/movies`, `/movie/603`, `/browse` render the real shell (navbar, footer, accent) |
| Catalogue API | `/api/home` 200, 5 hero + 12 rows + 297 providers |
| Search / browse / games | 200 with expected shapes |
| OTT | `/api/ott` 200 (2,441 B), `/api/ott/8` 200 (12,180 B) |
| Live watch | `/api/live-plan?kind=f1` 200 (22,296 B), `?kind=cricket` 200 (6,090 B), pages `/watch/f1` + `/watch/cricket` 200 |
| Cricket statistics | `/api/cricket/stats/{roster,player,h2h,team-h2h}` served from 4,700 split files; `scripts/verify-cricket-parity.mjs` reports **ALL PARITY CHECKS PASSED** against the Node implementation |
| Moctale insights | `/api/moctale/snapshot?type=movie&id=603` 200 (2,908 B real data) via a `fetch` transport (no `child_process`) |
| Moctale comments | Removed as authorised: the review-card count badge and its fixtures |
| Auth plumbing | `/api/watchlist`, `/api/tracking`, `/api/history` all return a stable `401 {"error":"Not signed in"}`, repeatable (no stream reuse); `/auth/callback?code=bogus` → 307 to `/login?error=link_expired` |
| Provider configuration | 14 video providers + 10 cricket servers read from the environment; `/api/live-plan?kind=cricket` lists all 10 (`Sony Liv - HIN` … `Trend48 - Willow 2`), cricket watch page renders the SERVERS picker |
| Tests | 507 passed / 50 files |
| Builds | worker 597 KB; SPA builds clean |

### Fixes made during migration that also affect the Vercel app

- `api/watchlist`, `api/tracking`, `api/history` built a **module-level**
  `NextResponse` for the unauthenticated case. A `Response` owns its body
  stream, so Workers threw
  `Cannot perform I/O on behalf of a different request` from the second request
  onwards. They now build it per call — a latent bug on Node too.
- `web/src/App.tsx` had `AuthProvider` outside `RouterProvider`; `useRouter()`
  inside the auth provider threw and blanked every page. Router now outermost.
- The SPA's watch page typed the plan as `{ servers }` while
  `PlaybackContainer` reads `{ providers, candidates }`, so the provider picker
  could never populate. Now uses `PlaybackPlan`.

## Blockers (not claimed as done)

1. **No Cloudflare deployment or CPU/memory measurement.** `CLOUDFLARE_API_TOKEN`
   is not set in this environment, so a separate Free test Worker was not
   deployed and no production limits were measured. `wrangler dev` (workerd) is
   the only runtime exercised.
2. **TMDB is unreachable from this machine** (`api.themoviedb.org` connection
   timeout, both IPv4 and IPv6). Live catalogue responses therefore fall back to
   the bundled sample data locally. Production screenshots come from the Vercel
   deployment; local ones show the same layout with sample artwork. The Worker's
   TMDB calls are plain `fetch` and are configured (`/api/health` reports
   `tmdb: true`), but live-data rendering was **not** verified here.
3. **No signed-in auth E2E.** No test credentials were provided and none were
   created. RLS, session refresh, My List and history sync were not exercised
   with a real session; only the unauthenticated paths and the callback redirect
   were verified.
4. **Visual comparison is partial.** Desktop/mobile captures exist for the shell
   and several routes, but the catalogue pages cannot be compared meaningfully
   while TMDB is blocked. Side-by-side pixel comparison was not completed.

## Configuration

`.dev.vars` is generated (gitignored) by `scripts/make-dev-vars.mjs`, which
copies `TMDB_API_KEY`, `NEXT_PUBLIC_SUPABASE_*`, `OPENSUBTITLES_API_KEY`,
`MOCTALE_COOKIE`, plus every numbered `VIDEO_PROVIDER_N_*`,
`CRICKET_SERVER_N_*` and `F1_SERVER_N_*` entry. Service-role keys are never
copied.

`nodejs_compat_populate_process_env` is enabled so modules that read
`process.env` at module scope see the bindings.

## Commands

```bash
npm run build:cf       # worker + SPA
npm run dev:cf         # build, then wrangler dev
npm run deploy:cf      # build, then wrangler deploy (needs CLOUDFLARE_API_TOKEN)
node scripts/verify-cricket-parity.mjs
node scripts/shoot.mjs http://127.0.0.1:8787 .tmp/shots/local
```
