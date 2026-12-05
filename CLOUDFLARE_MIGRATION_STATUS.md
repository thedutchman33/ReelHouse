# Cloudflare Workers Free migration — status

Branch: `feature/cloudflare-workers-free-migration`
Last updated: 2026-12-05

## Architecture

```
wrangler.jsonc        (production config — unchanged, not deployed in this task)
wrangler.test.jsonc   (isolated Workers Free test deployment)
├── worker/           API Worker (esbuild bundle, nodejs_compat)
│   ├── index.ts      routing, security headers, cookie handling
│   ├── api/          ported Next route handlers + Workers-native endpoints
│   └── shims/        next/server, next/headers, next/cache, server-only
└── web-dist/         Vite SPA (React 19 + react-router) — static assets
```

The 152 UI components and 34 of the original 40 route handlers are reused
unchanged through `next/*` shims. The browser and the API contract are the same
shapes the Next.js app produced.

## Test deployment (real Cloudflare runtime)

| Item | Value |
| --- | --- |
| URL | https://reelhouse-cf-test.ry2287616.workers.dev |
| Config | `wrangler.test.jsonc` (own name, **no routes/custom domains**) |
| Version | `ecf1add1-06fd-4b6f-bc88-c5a60b976325` |
| Worker startup | 10 ms (deploy output) |
| Upload | ~648 KiB / 168 KiB gzip; 4,834 static asset files |
| Env | 8 secrets uploaded with `wrangler secret bulk .dev.vars` (never committed) |
| Production | Untouched — no DNS, routes, or production deployment was changed |

The first deploy attempt failed with a transient `401` during asset upload and
succeeded on retry; no config change was needed.

## Completed and verified

| Area | Evidence on the deployed Worker |
| --- | --- |
| Live catalogue (real TMDB) | `/api/home` hero = The Man with the Bag / Clayface / Whalefall (not sample data), 12 rows; `/api/media/movie/603` = The Matrix; `/api/media/tv/1399` = Game of Thrones, 8 seasons |
| Search / browse / season | `/api/search?q=matrix&type=movie` 20 results; `/api/browse?type=movie` 159 items; `/api/seasons/1399/1` episodes |
| Video providers | `/api/watch-plan?type=movie&id=603` lists 13 movie-capable providers (VidReal is TV-only) and 14 on TV; every template expands with the right id/season/episode; default VidBolt (priority 10); built-in surface last |
| Provider origin allowlist | Every candidate carries `allowedOrigins`; `/api/watch-plan` includes Videasy's `vidy.st` + `www.vidy.st` + `videasy.to` and VidFast's `.vc` + `.pro` |
| Cricket servers | `/api/live-plan?kind=cricket` lists all 10 (`Sony Liv - HIN` … `Trend48 - Willow 2`); deployed `/watch/cricket` picker shows all 10 |
| Cricket statistics | roster men 507,412 B / women 343,306 B; player index 0 = Adeshola Adekunle; h2h and team-h2h 200; unknown player 404 |
| F1 | `/api/live-plan?kind=f1` 42 servers; `/watch/f1` served |
| OTT | `/api/ott` 200 (2,441 B), `/api/ott/8` 200 (12,180 B) |
| Moctale insights | `/api/moctale/snapshot?type=movie&id=603` 200 with real title/year/vibes/videos (`moctale.in` URLs) — comments remain removed |
| Auth plumbing | `/api/watchlist` stable `401` across repeats; `/auth/callback?code=bogus` 307 → `/login?error=link_expired` on the test host |
| API caching | `/api/home` `X-RH-Cache: HIT`, `Age: 77` on repeat; 300 s TTL |
| Static assets | `/` 200 `Content-Type: text/html`, `CF-Cache-Status: HIT` |
| Error handling | `/api/nope` 404; `GET /api/progress` 405 with `Allow: POST` |
| Tests | **509 passed / 50 files** |
| Builds | `tsc -p tsconfig.cf.json` clean; SPA + Worker build clean |

A live verification script (`.tmp/verify-live.mjs`, not committed) ran **44/44
checks** against both `wrangler dev` and the deployed Worker.

### Visual comparison

| Page | Production `reelhouse.me` | Local Worker | Deployed test Worker |
| --- | --- | --- | --- |
| `/watch/movie/603` desktop + mobile | VidBolt default, picker, The Matrix metadata, cast | Identical shell/content/picker | Identical |
| `/watch/cricket` desktop + mobile | Sony Liv - HIN default, all 10 servers | Identical | Identical |

The provider iframe itself shows a grey blocked-document placeholder in the
headless captures **on production as well** (the provider refuses or blocks this
environment/geo). That is upstream, not a parity defect; it also means actual
stream playback inside the iframe was not verified here.

Known metadata difference: the SPA uses one document title
(`REELHOUSE - Movies, TV, Anime, Formula 1, Cricket & Games`), while production
sets per-page titles (`The Matrix Watch | REELHOUSE`). This is not a visual
difference but is a real parity gap; fixing it needs client-side title updates.

## Provider configuration moved out of the environment

Cloudflare Workers Free allows **64 environment variables per Worker**. The
numbered provider variables consumed 132 of them (92 `VIDEO_PROVIDER_*`, 40
`CRICKET_SERVER_*`), all public data.

| Before | After |
| --- | --- |
| `.env.local`: 140 vars | `.env.local`: 8 vars |
| `.dev.vars`: 139 vars | `.dev.vars`: 8 vars |
| Worker: 0 provider config loaded (missed in `.dev.vars`) | Worker: catalogue compiled into the bundle |

- `src/config/video-providers.ts` — all 14 providers, with name, priority,
  movie/TV/anime templates, `mediaTypes`, `reports*`, `postMessageOrigins`.
- `src/config/cricket-servers.ts` — all 10 servers, with name, URL, language,
  priority and media-type guard.
- `src/config/f1-servers.ts` — unchanged; the design both files follow.
- `src/lib/playback/registry.ts` and `src/lib/cricket-playback.ts` are the only
  readers. The Next app and the Worker call the same registry, so there is one
  catalogue, not two.
- `scripts/make-dev-vars.mjs` no longer copies numbered vars and now also copies
  `TMDB_API_BASE` / `TMDB_IMAGE_BASE`.

**Environment variables still required (all secrets or deployment-specific):**

```
TMDB_API_KEY
TMDB_API_BASE            # optional override (api.tmdb.org here)
TMDB_IMAGE_BASE          # optional override
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
OPENSUBTITLES_API_KEY
OPENSUBTITLES_USERNAME
OPENSUBTITLES_PASSWORD
MOCTALE_COOKIE
```

`SITE_URL` is a non-secret `vars` entry in `wrangler.jsonc` / `wrangler.test.jsonc`.
The Supabase service-role key is never copied to the Worker.

### Provider origin allowlist for progress messages

`EmbedSurface` now requires both checks before reading a `postMessage`:

1. `event.source === frame.contentWindow` (one embed cannot speak for another), and
2. `event.origin` is in the allowlist built by the registry from the provider's
   own template origins, documented redirect hosts (`postMessageOrigins`) and
   `www.` variants.

This mirrors 7reels' fixed player-host allowlist while still tolerating the
`vidy.st → videasy.to` and `vidfast.vc → vidfast.pro` redirects that previously
required dropping origin equality. Cricket (same-origin proxy) and F1 fall back
to the loaded URL's own origin, which is what the client adds automatically.

## Worker-specific defects found by real deployment

1. **Module-scope clock is frozen during Workers startup.** `todayISO` evaluated
   to `1970-01-01`, so every hero pick failed `releaseDate <= today` and
   `/api/home` silently served the sample hero. Date helpers are now computed
   per request in `src/lib/tmdb.ts`.
2. **TMDB fan-out exceeded the runtime's 6 simultaneous connections.** The home
   rows fire 13 requests; queued requests burned their 5 s `AbortSignal` before
   they ran. A Worker-only limiter (4 concurrent) in `src/lib/tmdb.ts` fixed it.
3. **`TMDB_API_BASE` was not copied into `.dev.vars`,** so local Workers used the
   canonical host, which this machine's DNS resolves to a blackholed address.
   The documented `api.tmdb.org` fallback is now copied, and local live data works.

The local TMDB failure was **network/DNS, not the application**: `curl` to
`api.themoviedb.org` timed out, public DNS returned Fastly IPs, and a direct
request to that IP answered `401` (expected without a key). `image.tmdb.org`
always worked. No app change was needed for that symptom beyond (3).

## CPU measurements (Workers Free)

Measured with `wrangler tail --format json` on the deployed Worker. Workers Free
allows **10 ms CPU per invocation** (confirmed against Cloudflare's limits page,
updated 2026-10-29); waiting on I/O does not count.

| Request | CPU (warm) | Notes |
| --- | --- | --- |
| `/api/health` | 1 ms | |
| `/api/watch-plan?type=movie&id=603` | 1–6 ms | cached plan |
| `/api/live-plan?kind=f1` | 1–3 ms | |
| `/api/cricket/stats/roster` | 1–8 ms | static-asset JSON |
| `/api/media/movie/603` | 7 ms cold | |
| `/api/nope` (404) | 1 ms | |
| `GET /api/progress` (405) | 19 ms | one outlier |
| `/api/home` cache **HIT** | 1–2 ms | normal user path |
| `/api/home` cache **MISS** | **31–64 ms** | rebuilds 13 rows + hero |

**Conclusion:** the common path (cached home, plans, stats, static assets) is
comfortably inside 10 ms. A `/api/home` cache miss is consistently 3–6× over the
Free CPU budget. Cloudflare's documented "built-in flexibility" allowed those
requests to complete during testing (no `1102` observed), but a cold miss every
5 minutes per colo could start hitting `Error 1102: Worker exceeded resource
limits`. **Do not claim guaranteed Free-tier CPU fit for `/api/home` cold misses.**

Next action if that must be eliminated: split `/api/home` into per-row endpoints
(each one TMDB call, ~2–4 ms) or serve a precomputed home payload. Both keep the
UI; the first makes rows load progressively.

Memory (128 MB limit) and subrequest counts are **not exposed** by `wrangler
tail`; they were not measured. The home fan-out is bounded to 4 concurrent TMDB
connections and stays well under the 50-subrequest Free cap by construction.

## Not done / blockers

1. **`/api/home` cold-miss CPU** — see above. Measured, documented, not yet
   redesigned.
2. **Signed-in auth E2E** — no test credentials were provided. Login, logout,
   OAuth, refresh, recovery, RLS, My List/history sync and notifications were
   not exercised with a real session; only 401/callback behaviour was verified.
3. **Provider iframe playback** — the players return a blocked/403 document in
   this environment, on production too; stream playback itself is unverified.
4. **Memory and subrequest counts** — not exposed by the available tooling.
5. **Per-page document titles** — the SPA keeps one title; production uses
   route-specific titles.

## Commands

```bash
npm run build:cf       # worker + SPA
npm run dev:cf         # build, then wrangler dev

# Isolated Free test deployment (never production)
node node_modules/wrangler/bin/wrangler.js secret bulk .dev.vars --config wrangler.test.jsonc
node node_modules/wrangler/bin/wrangler.js deploy --config wrangler.test.jsonc
node node_modules/wrangler/bin/wrangler.js tail reelhouse-cf-test --config wrangler.test.jsonc --format json

node scripts/verify-cricket-parity.mjs
node scripts/shoot.mjs https://reelhouse-cf-test.ry2287616.workers.dev .tmp/shots/live-deployed
```
