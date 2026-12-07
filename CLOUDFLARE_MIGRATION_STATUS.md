# Cloudflare Workers Free migration — status

Branch: `feature/cloudflare-workers-free-migration`
Last updated: 2026-12-06

## Architecture

```
wrangler.jsonc        (production config — unchanged, not deployed in this task)
wrangler.test.jsonc   (isolated Workers Free test deployment)
├── worker/           API Worker (esbuild bundle, nodejs_compat)
│   ├── index.ts      routing, security headers, cookie handling
│   ├── api/          ported Next route handlers + Workers-native endpoints
│   └── shims/        next/server, next/headers, next/cache, server-only
├── supabase/functions/anilist-relay/  authenticated AniList transport (CF only)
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
| Version | `61ca9c6c-8ad8-4c4f-9c7d-4d3857fdd854` |
| Worker startup | 8 ms (deploy output) |
| Upload | 714.13 KiB / 198.81 KiB gzip; 4,857 static asset files |
| Env | 9 secrets uploaded with `wrangler secret bulk .dev.vars` (never committed), including `ANILIST_RELAY_SECRET` |
| Production | Untouched — no DNS, routes, or production deployment was changed |

The first deploy attempt failed with a transient `401` during asset upload and
succeeded on retry; no config change was needed.

## AniList relay (verified against the deployed Supabase runtime)

AniList blocks most Cloudflare Worker IPs at its edge (its developers cite
platform abuse). The Worker therefore sends the unchanged GraphQL queries to
`https://zhttohwjhtrrtsxnqsqs.supabase.co/functions/v1/anilist-relay`, which runs
on Supabase Edge Runtime and calls the official `https://graphql.anilist.co`
endpoint. This removes the Vercel dependency without changing AniList IDs,
queries, artwork URLs, recommendations, seasons, or response mapping.

| Check | Result (deployed Supabase runtime) |
| --- | --- |
| Anime search (`bleach`, same query as the app) | HTTP 200; 13 results; first = Bleach, id 269; AniList artwork URL returned |
| Anime detail (same query as the app) | HTTP 200; Naruto id 20; 220 episodes; 12 relation edges; 20 recommendation nodes; 26 streaming episodes |
| Artwork | `HEAD` on two covers + one banner = HTTP 200, `image/png`/`image/jpeg`; `Cache-Control` present |
| Repeated requests | 8/8 probe calls HTTP 200; every AniList sub-call 200; wall 0.77–2.35 s, AniList 0.53–0.62 s |
| Rate limit | AniList returned `x-ratelimit-limit: 30`; remaining fell 29 → 14 over 8 probes (two upstream calls each) |
| Relay cache | Same search first 2.1 s (`MISS`), repeat 391 ms (`HIT`) |
| Relay auth | Wrong shared secret → 401; mutation → 400; unknown variable → 400 |
| Local Worker end-to-end | `/api/search?q=bleach&type=anime` 200/13; `/api/media/anime/20` 200/Naruto 220 eps; warm detail 7 ms |
| Anime browse/row | `/api/browse?type=anime` 200/40 items/125 pages; `/api/home/rows/anime` 200/18 items |
| Anime year filter | `/api/browse?type=anime&genre=Adventure&year=2024` 200/40 AniList items (the query also fixed two pre-existing AniList schema mistakes: `startDate_lesser` and integer `FuzzyDateInt` YYYYMMDD) |
| Previously failing title | `/api/media/anime/195604` now 200 (Black Clover S2, 2 seasons, 170 episodes, 12 recommendations) |
| **Deployed Cloudflare Worker** | Search 200/13 Bleach; detail 200/Naruto 220 eps; filtered browse 200/40 AniList items; anime row 200/18; `/anime/20` and `/anime/195604` return HTML shells |
| Cache correctness | Bumped the Worker cache namespace to v2 and stopped caching 404s; a pre-relay cached 404 no longer masks a recovered title |
| Artwork CSP | Added `https://*.anilist.co` to `img-src` in both Worker and Next CSPs |

The relay requires `ANILIST_RELAY_SECRET`, accepts only POST GraphQL queries
(no mutations/subscriptions), rejects introspection and unknown variables, caps
body/query/variable sizes, caches successful responses, and allows at most 24
upstream calls/minute per isolate. The Worker also caches relay responses in the
edge Cache API. Supabase Free includes 500,000 Edge Function invocations/month
and 5 GB egress; no paid infrastructure is required. The temporary probe function
was deleted after testing; only `anilist-relay` remains.

## F1 data sources (all free)

| Source | Used for | Contract |
| --- | --- | --- |
| OpenF1 (`api.openf1.org/v1`) | Primary live and historical sessions, laps, telemetry | Unchanged from production. Blocks all keyless traffic while a live session runs |
| [GP-Tempo](https://www.gp-tempo.com) `/api/*` | Free FastF1-derived archive: results, every lap/sector/tyre/speed trap, weather, race positions, pits, per-lap telemetry and circuit geometry | Published about 20 minutes after a session ends. Fetched only when OpenF1 has no session or its car-data pull fails |
| F1 official live timing (SignalR Core, LongPolling) | Anonymous timing tower, stints, weather and session state during a running session | Timing only; CarData/Position topics require an F1 TV subscription, so they are never requested |
| [Formula-Timer](https://formula-timer.com/analytics) | Reference for the analytics chips only — no data is scraped from it | — |

**Free/live boundary:** no free source publishes live car telemetry
(speed/throttle/brake/gear/RPM). During an active session the telemetry tab
therefore shows the production-style "live car telemetry unavailable" panel;
after the session, GP-Tempo's real recorded traces load automatically. Live
timing, classification, lap times and all analytics fields stay available
throughout.

## Completed and verified

| Area | Evidence on the deployed Worker |
| --- | --- |
| Live catalogue (real TMDB) | `/api/home/hero` = The Man with the Bag / Clayface / Whalefall (not sample data), 12 separate row endpoints; `/api/media/movie/603` = The Matrix; `/api/media/tv/1399` = Game of Thrones, 8 seasons |
| Home page | All 12 rows render on the deployed SPA (Trending, Top 10, India, Bollywood, Doomsday, Anime, New, Acclaimed, Editor's, Sci-Fi, Action, Comedy); hero artwork fills in per slide |
| F1 page | `/api/f1/schedule` 200 with the full OpenF1 2026 calendar (23 rounds, 2 test weekends, real meeting/session keys); `/f1` hero, circuit map, weekend strip, season calendar and Championship Standings verified |
| F1 session data while OpenF1 is locked | Classification 200 with 22 drivers, every lap, sectors, tyres, speed traps, weather and race positions; telemetry 200 with circuit map and speed/throttle/brake/gear/RPM traces; official live timing 200 from F1's SignalR tower. Sources: GP-Tempo's free archive + F1's anonymous live timing (below) |
| F1 analytics | 2026 Qualifying: classification (22), potential drivers/teams, fastest laps, best sectors, lap-time evolution, pace, tyre degradation, top speed, speed vs lap time, driver times, lap-time matrix and weather trend all render; telemetry auto-selects the three fastest laps of a completed session with circuit map, speed trace and delta chart |
| F1 tabs and dialogs | Analytics, Telemetry, Standings, Drivers and the session dropdown were exercised at 1600×1000; no 5xx on the page |
| F1 historical seasons | 2023, 2024 and 2025 Race classifications return 200 with 20 drivers, official portraits, every lap and stints. Fallback keys are negative; the results/telemetry routes and session resolver now accept and resolve them |
| F1 portraits | 19–21 driver portraits per season render from bundled official F1 CDN URLs; OpenF1, GP-Tempo and the live timing tower share the same map, so no row falls back to initials unless the driver has no published photo |
| F1 driver careers | All 25 current-grid profiles return non-zero career starts/wins/podiums/poles from bundled official totals when Jolpica rate-limits Cloudflare. Max Verstappen: 255 starts, 75 wins, 140 podiums, 51 poles, 2015–2026. The client cache-busts the route after a bundle change so Cloudflare's edge cache cannot serve the old zeroed response |
| F1 race gaps | Classification uses the cumulative session clock (`Time`) at each driver's final lap. The 2026 São Paulo race now shows NOR leader, VER +14.602 and HAD +24.485 instead of the bogus +3136.879 values from summed lap times |
| Cricket page | `/api/cricket?gender=men` 19 fixtures / 59 results / 100 players; `/api/cricket/rankings` 3 tables; `/cricket` desktop render verified |
| Document titles | Home, static routes and data routes set the production strings, including on client-side navigation (`TV Shows \| REELHOUSE`, `The Matrix Watch \| REELHOUSE`) |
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
| Tests | **514 passed / 52 files** |
| SPA navigation | Route-shaped skeletons for browse/detail/watch/F1/cricket/settings; shell is no longer remounted, footer stays below the fold, and the full-screen transition overlay is disabled in the SPA |
| Browse OTT filter | Loaded from `/api/ott` in the SPA; 23 providers match production/home; Netflix filter returns 160 results |
| Hover prefetch | A title's detail payload is fetched after hover/focus intent and reused on click (one request total) |
| Full route sweep | 31 page files / **35 concrete routes**, desktop and mobile: 200s, zero horizontal overflow, no page errors. `/anime/[id]` now has a working AniList detail source through the authenticated Supabase relay |
| Full API sweep | **75 checks across all 41 API route files**: zero 5xx after bounding `/api/cricket/player-photos` (Workers Free allows 50 subrequests); auth routes correctly return 401 |
| Dead-code cleanup | Removed 286 lines of confirmed-unused UI/icons and helper functions; every symbol was grep-checked across app, worker, scripts and tests before deletion. Intentional dev tooling and over-exported internal helpers were kept |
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

The SPA now applies production's per-page titles (see `web/src/lib/page-title.ts`),
including on client-side navigation; the shell no longer keeps one title for every
route.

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
4. **workerd rejects `cache: "force-cache"` before sending the request.** Workerd
   throws `TypeError: Unsupported cache mode: force-cache`, so every BCCI and ICC
   fetch rejected and the cricket dashboard/rankings returned 502. Next's default
   fetch cache is already force-cache, so the option was removed from all five
   cricket providers with no change on Vercel.
5. **OpenF1 blocks every keyless request while any session is live** (historical
   data included), which is exactly when `/f1` is opened. `/api/f1/schedule` now
   falls back to a complete OpenF1 calendar snapshot (all imagery, circuit links,
   real keys and session ends), stored gzip+base64 in
   `src/data/f1-schedule-2026.ts` and parsed only when needed. This keeps the
   hero, map and every schedule section identical to production. Other years
   still use f1api.dev's weekend times. An optional `OPENF1_API_KEY` bearer token
   is honoured when present.
6. **Jolpica rate-limits Cloudflare's shared egress** (429), while Vercel's cache
   keeps production answering. `/api/f1/standings` falls back to a compressed
   2026 standings snapshot (`src/data/f1-standings-2026.ts`), so the tab renders.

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
| `/api/home` (frame: OTT rail + live flag) | 7 ms | cold miss |
| `/api/home/hero` (slide list) | 5 ms | cold miss |
| `/api/home/hero-art/:type/:id` | 2–4 ms | one slide's logo + certification |
| `/api/home/rows/*` (10 rows) | 1–7 ms | cold miss, one TMDB call each |
| `/api/home/rows/doomsday` | **11 ms** | per-id MCU details; one over the limit |
| `/api/f1/schedule` (warm isolate) | 2–5 ms | compressed snapshot already parsed |
| `/api/f1/schedule` (fresh isolate) | **5–30 ms** | gzip decode + 73 KB JSON parse; edge-cached 5 min, stale 24 h |
| `/api/live` | **18–33 ms** | F1 schedule + cricket dashboard (players skipped) |
| `/api/f1/standings` | 9–59 ms | Jolpica 429 path plus snapshot decode on a cold isolate |

**Conclusion:** the old `/api/home` cold miss (31–64 ms) is gone; the worst home
row is 11 ms (`doomsday`). `/api/f1/schedule` is 2–5 ms once an isolate has
parsed the snapshot, but a fresh isolate still pays 5–30 ms. `/api/live` remains
18–33 ms, and standings can reach 59 ms on the first Jolpica failure. **Do not
claim every Workers Free invocation is under 10 ms.** Cloudflare's documented
"built-in flexibility" has so far let these finish without `1102`, but that is
not a guarantee. Caching the schedule response at the edge (`s-maxage=300`,
`stale-while-revalidate=86400`) keeps the common path off the Worker entirely.

Memory (128 MB limit) and subrequest counts are **not exposed** by `wrangler
tail`; they were not measured. The home fan-out is bounded to 4 concurrent TMDB
connections and stays well under the 50-subrequest Free cap by construction.

### CPU reductions (2026-12-07)

The 73 `exceededResources` errors on 2026-12-07 (11:40–11:42Z, colo SIN) all hit
the 10,000 µs ceiling, so the budget was being spent by **handler work**, not by
startup (`startupCpuTimeUs` was 0 on every failed invocation). With ~1.5 API
requests a minute, a 5-minute TTL left almost every invocation doing the full
data path, so miss cost and miss rate both had to come down:

* **Miss rate** — row policy is now per row: `trending`/`top10` stay at 300 s
  (TMDB day/week feeds), the ranking and genre rows are 1800 s, and `doomsday`
  (16 TMDB reads, 11 ms) is 6 h. `/api/home` is 900 s, `/api/f1/schedule` 600 s,
  `/api/live` 60 s (was 30 s). A hit costs well under 1 ms; a miss costs 5–30 ms.
* **Per-request copying** — `worker/lib/cache.ts` now stores the body by wrapping
  the stream instead of reading it with `arrayBuffer()`, and `worker/index.ts`
  only buffers a response when a `Set-Cookie` has to be merged. Both remove a
  full payload copy (the home frame is ~200 KB) from every request.
* **TMDB queue** — `withTmdbSlot` backs its poll off 4 → 16 ms. The doomsday row
  queues 16 calls through 4 slots, and each wake-up was CPU.
* **Shared calendar** — `getF1Schedule` memoizes the built season per isolate for
  5 minutes (the same window `of1` asks upstream to revalidate), shared by
  `/api/f1/schedule`, `/api/live` and the session centre. It is never memoized on
  failure, so a 502 can be retried immediately.

These numbers in the table above were measured **before** these changes; re-run
`wrangler tail --format json` and confirm the miss paths before quoting them.
`/api/live` (18–33 ms) and the first standings 429 path (up to 59 ms) still do
their full composition on a miss — only the paid plan raises that ceiling.

## Not done / blockers

1. **Remaining cold-miss CPU** — `rows/doomsday` (11 ms), `/api/f1/schedule`
   fresh isolates (5–30 ms), `/api/live` (18–33 ms) and the first standings 429
   path (up to 59 ms) are still above 10 ms. See the table above.
2. **Live car telemetry** — free sources publish no speed/throttle/brake/gear/RPM
   during an active session; GP-Tempo's archive appears after the session. All
   other live F1 data (timing tower, classification, laps, weather) is restored.
3. **Signed-in auth E2E** — `scripts/e2e-auth.mjs` now covers password login, a
   wrong-password rejection, access-token identity, refresh-token exchange, anon
   RLS denial (read + write) and a My List insert/read/delete round trip. It
   **skips with exit 2** because no dedicated test account was supplied. Run it
   with `E2E_SUPABASE_EMAIL` / `E2E_SUPABASE_PASSWORD`; cross-user isolation still
   needs a second account.
4. **Provider iframe playback** — the players return a blocked/403 document in
   this environment, on production too; stream playback itself is unverified.
5. **Memory and subrequest counts** — not exposed by the available tooling.
6. **Direct Cloudflare → AniList** — remains blocked at AniList's edge. The test Worker now reaches AniList through the Supabase relay; direct calls are still not attempted. Do not add header/query workarounds; the block is IP-level and AniList's developers recommend a non-shared service.
7. **Production rollout** — the isolated test Worker is on `61ca9c6c-8ad8-4c4f-9c7d-4d3857fdd854` with the relay and secret. Production Cloudflare has not been deployed; Vercel production remains untouched and uses AniList directly. Before production, upload `ANILIST_RELAY_SECRET` and deploy with the production config.

### Home row intermittent 500s

`/api/home/rows/*` intermittently returned Cloudflare 1101 (`Worker threw
exception`) under the home page's twelve parallel row requests. `wrangler tail`
showed the real cause: the TMDB concurrency limiter parked a resolver in a
module-level queue, and the runtime cancelled the waiting request because the
promise was resolved from a *different* request context. The limiter now polls
its own slot instead of parking a cross-request resolver. A burst of
**324 unique concurrent row requests (27 rounds × 12 rows)** then completed
with zero HTTP 500s, and the 31-page audit passes.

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

# AniList relay (Supabase Edge Runtime)
supabase functions deploy anilist-relay --remote=<reelhouse-project-ref> --use-api --no-verify-jwt
supabase secrets set ANILIST_RELAY_SECRET=<server-secret> --remote=<reelhouse-project-ref>
```
