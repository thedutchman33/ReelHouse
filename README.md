<div align="center">

<img src="docs/readme/banner.svg" width="100%" alt="Reelhouse — films, series, anime, Formula 1, cricket and games in one tab"/>

<br/>

<img src="https://readme-typing-svg.demolab.com?font=JetBrains+Mono&weight=600&size=17&pause=900&color=34D399&center=true&vCenter=true&width=860&lines=Films%2C+series+%26+anime+in+one+library;F1+live+timing%2C+telemetry+%26+standings;Cricket+ball+by+ball%2C+scorecards+included;A+free-tier+Worker%2C+514+tests%2C+real+data" alt="Films, series and anime in one library"/>

<br/>

<img src="https://img.shields.io/badge/Next.js-16.3.1-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 16.3.1"/>
<img src="https://img.shields.io/badge/React-19.2-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19"/>
<img src="https://img.shields.io/badge/TypeScript-5.5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5.5"/>
<img src="https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS"/>
<br/>
<img src="https://img.shields.io/badge/Cloudflare_Workers-free_tier-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Cloudflare Workers"/>
<img src="https://img.shields.io/badge/Supabase-auth_%2B_postgres-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white" alt="Supabase"/>
<img src="https://img.shields.io/badge/TMDB-live_metadata-01B4E4?style=for-the-badge&logo=themoviedatabase&logoColor=white" alt="TMDB"/>
<img src="https://img.shields.io/badge/tests-514_passing-10B981?style=for-the-badge&logo=vitest&logoColor=white" alt="514 tests passing"/>

<br/><br/>

<table>
<tr>
<td align="center" width="140"><a href="#the-90-second-tour"><b>🎬 Tour</b></a></td>
<td align="center" width="140"><a href="#whats-in-the-box"><b>✨ Features</b></a></td>
<td align="center" width="140"><a href="#live-sport"><b>🏁 Live sport</b></a></td>
<td align="center" width="140"><a href="#built-for-the-free-tier"><b>🧩 Architecture</b></a></td>
<td align="center" width="140"><a href="#numbers-measured"><b>📈 Numbers</b></a></td>
<td align="center" width="140"><a href="#quick-start"><b>⚡ Quick start</b></a></td>
</tr>
</table>

<br/>

<sub><b>Reelhouse</b> is a streaming front end for films, series, anime, motorsport, cricket and browser games. The shell is static, the data is cached at the edge, and your library lives in your browser until you sign in.</sub>

<br/>

<a href="https://reelhouse.me"><b>🌐 reelhouse.me</b></a>

<br/><br/>

<img src="docs/readme/divider.svg" width="100%" alt=""/>

</div>

<div align="center">

## The 90-second tour

</div>

<img src="docs/readme/tour.gif" width="100%" alt="Animated tour: home page, a review panel, Formula 1, cricket, trailers, games and what's new"/>

<div align="center"><sub>Home → reviews → Formula 1 → cricket → trailers → games → what's new. Captured from <b>reelhouse.me</b> on 7 December 2026 — no mockups.</sub></div>

<br/>

<div align="center">
<img src="docs/readme/divider.svg" width="100%" alt=""/>
</div>

<div align="center">

## What's in the box

</div>

<table>
<tr>
<td width="33%" valign="top"><b>🎬 Three catalogues, one search</b><br/><sub>Hollywood, Bollywood and anime share one search box, one watchlist and one Continue Watching rail. Twelve curated home rows, all from live metadata.</sub></td>
<td width="33%" valign="top"><b>🏁 Formula 1, not just a table</b><br/><sub>Season calendar, circuit maps, live timing tower, classification, race analytics and post-session telemetry — with 42 servers behind the live player.</sub></td>
<td width="33%" valign="top"><b>🏏 Cricket, ball by ball</b><br/><sub>BCCI fixtures and live scores, ICC rankings, full scorecards, squads, player profiles and career splits built from 9,968 Cricsheet matches.</sub></td>
</tr>
<tr>
<td valign="top"><b>🎞 Trailers inside the feed</b><br/><sub>A dedicated trailer space with topics, instant search and a player that opens in the card — then jump to the title without losing your place.</sub></td>
<td valign="top"><b>💬 Reviews with a verdict</b><br/><sub>The <i>Vibe Chart</i> splits a title into what it delivers; the <i>Moctale Meter</i> turns the community split into one number, with the most-liked takes beside it.</sub></td>
<td valign="top"><b>🔔 A calendar on autopilot</b><br/><sub>Follow a series and its schedule joins your timeline. Premieres, episodes and live windows arrive before they drop, with release-day alerts in the bell.</sub></td>
</tr>
<tr>
<td valign="top"><b>▶️ One player, 14 sources</b><br/><sub>Priority-ordered server chips, a live Mbps test, automatic fallback where the provider reports failure, and resume that survives every switch.</sub></td>
<td valign="top"><b>🎮 Games between episodes</b><br/><sub>A live directory of browser games you can filter by how they run and launch in a tab. Reelhouse hosts none of them — every card opens the project's own page.</sub></td>
<td valign="top"><b>📚 A library that follows you</b><br/><sub>localStorage first, Supabase mirror when signed in. One card per title, newest episode wins, and a shared browser never leaks one account into another.</sub></td>
</tr>
</table>

<br/>

<div align="center">
<img src="docs/readme/divider.svg" width="100%" alt=""/>
</div>

<div align="center">

## The catalogue

</div>

<table>
<tr>
<td width="50%"><img src="docs/readme/home.webp" alt="Reelhouse home: hero, continue watching, OTT rail and curated rows"/></td>
<td width="50%"><img src="docs/readme/browse.webp" alt="Movies grid with genre, year and sort filters"/></td>
</tr>
<tr>
<td align="center"><b>🏠 Home</b><br/><sub>Hero · continue watching · OTT rail · 12 rows</sub></td>
<td align="center"><b>🎞 Movies and series</b><br/><sub>Genre · year · sort over a live catalogue</sub></td>
</tr>
</table>

<sub>Anime is a first-class catalogue, not a bolted-on tab: AniList supplies artwork, seasons, relations and recommendations through an authenticated Supabase relay, because AniList blocks most Worker egress at the IP level. OpenF1's calendar and Jolpica's standings fall back to bundled snapshots the moment the live source says no.</sub>

<br/>

<div align="center">
<img src="docs/readme/divider.svg" width="100%" alt=""/>
</div>

<div align="center">

## Live sport

</div>

<table>
<tr>
<td width="50%"><img src="docs/readme/f1.webp" alt="Formula 1 page: next race hero, circuit map, weekend strip and season calendar"/></td>
<td width="50%"><img src="docs/readme/cricket.webp" alt="Cricket page: live match centre, fixtures and results"/></td>
</tr>
<tr>
<td align="center"><b>🏁 Formula 1</b><br/><sub>Circuit map · weekend strip · championship standings</sub></td>
<td align="center"><b>🏏 Cricket</b><br/><sub>Live scores · match centre · squads</sub></td>
</tr>
</table>

<img src="docs/readme/sport.gif" width="100%" alt="Animated: F1 race analytics with lap-time chart, then cricket calendars"/>

<table>
<tr><th align="left" width="33%">Formula 1</th><th align="left" width="33%">Cricket</th><th align="left">Shared by both</th></tr>
<tr>
<td valign="top"><sub>2026 calendar with real meeting and session keys · live timing tower over SignalR · classification with every lap, sector, tyre and speed trap · pace, degradation, potential and lap-time matrix charts · telemetry traces after the session, from GP-Tempo's archive · driver careers with official totals · circuit geometry.</sub></td>
<td valign="top"><sub>Men's and women's fixtures from the BCCI feed · live scores polled on a 60-second window · scorecards, fall of wickets, extras · ICC team and player rankings · player profiles and verified headshots · career totals, player head-to-head and team records from Cricsheet.</sub></td>
<td valign="top"><sub>One watch stage: server dock, source picker, live window, no watchlist noise. Ten cricket channels and 42 F1 servers are checked-in TypeScript catalogues — not 132 environment variables.</sub></td>
</tr>
</table>

<sub><b>The free/live boundary, stated plainly:</b> no free source publishes live car telemetry. During a running session the telemetry tab says so; after the session, GP-Tempo's real recorded traces load automatically. Live timing, classification, laps and weather stay available throughout.</sub>

<br/>

<div align="center">
<img src="docs/readme/divider.svg" width="100%" alt=""/>
</div>

<div align="center">

## Reviews with a verdict

</div>

<img src="docs/readme/detail.webp" width="100%" alt="Movie detail page with Vibe Chart, Moctale Meter, top reviews and cast"/>

<table>
<tr>
<td width="33%" valign="top"><b>🍩 Vibe Chart</b><br/><sub>What a title actually delivers, as a share of its genres. Hover any slice and the centre reads it back.</sub></td>
<td width="33%" valign="top"><b>🧭 Moctale Meter</b><br/><sub>The community split — skip, timepass, go for it, perfection — collapsed into one verdict and a vote count.</sub></td>
<td width="33%" valign="top"><b>💬 Top Reviews</b><br/><sub>The most-liked takes from Moctale, with their badges and likes, one click from the live conversation.</sub></td>
</tr>
</table>

<sub>Community data is optional by design: with <code>MOCTALE_COOKIE</code> unset the card degrades to its empty state and nothing else on the page changes. The detail payload is an edge-cached route, so the reviews arrive beside content that is already on screen.</sub>

<br/>

<div align="center">
<img src="docs/readme/divider.svg" width="100%" alt=""/>
</div>

<div align="center">

## Your calendar, on autopilot

</div>

<table>
<tr>
<td width="50%"><img src="docs/readme/calendar.webp" alt="Release calendar: month grid with movie, series and episode counts"/></td>
<td width="50%"><img src="docs/readme/whats-new.webp" alt="What's new feed: trailers, reviews, catalogue, sport, calendar and games"/></td>
</tr>
<tr>
<td align="center"><b>🗓 Release calendar</b><br/><sub>Month grid · day panel · type and count filters</sub></td>
<td align="center"><b>🆕 What's new</b><br/><sub>The platform feed · every card opens a real route</sub></td>
</tr>
</table>

<sub>Following turns the calendar into your calendar: followed series contribute their next episodes, season premieres and live windows, and the bell picks up release-day alerts. Nothing is invented — an unfollowed show simply is not there.</sub>

<br/>

<div align="center">
<img src="docs/readme/divider.svg" width="100%" alt=""/>
</div>

<div align="center">

## Built for the free tier

</div>

<img src="docs/readme/architecture.svg" width="100%" alt="System map: viewer SPA, Cloudflare edge with static assets and the API Worker, and the sources behind it"/>

<table>
<tr><th align="left" width="30%">Constraint</th><th align="left">What it forced</th></tr>
<tr><td><b>10 ms CPU per invocation</b></td><td>One home page became <b>12 row endpoints</b>. Every catalogue route is edge-cached with its own TTL and a stale window, and a hit costs well under 1 ms.</td></tr>
<tr><td><b>50 subrequests per request</b></td><td>A Worker-only TMDB queue (4 concurrent) that polls its own slot instead of parking a resolver across request contexts — 324 concurrent row requests, zero 500s.</td></tr>
<tr><td><b>64 environment variables</b></td><td>All 14 video providers and 10 cricket channels moved into <code>src/config/*.ts</code> beside the 42 F1 servers, and are compiled into the bundle. 132 vars became 0.</td></tr>
<tr><td><b>128 MB of memory</b></td><td>Bodies are streamed into the cache instead of copied with <code>arrayBuffer()</code>, and a response is only buffered when a <code>Set-Cookie</code> actually has to be merged.</td></tr>
<tr><td><b>AniList blocks Worker IPs</b></td><td>An authenticated Supabase Edge relay accepts only GraphQL queries, rejects mutations and introspection, and caches what it fetches.</td></tr>
<tr><td><b>workerd is not Node</b></td><td><code>next/*</code> shims let 34 existing route handlers run unchanged, so the browser and the API keep exactly the shapes the Next.js app produced.</td></tr>
</table>

<details>
<summary><b>🔬 Cold request, end to end</b> (click to expand)</summary>

```mermaid
sequenceDiagram
    autonumber
    participant V as Viewer
    participant E as Cloudflare edge
    participant C as Cache API
    participant W as API Worker
    participant S as Source
    V->>E: GET /api/home/rows/trending
    E->>C: match(request)
    alt hit
        C-->>E: stored JSON + Age
        E-->>V: 200, under 1 ms
    else miss
        E->>W: invoke
        W->>S: fetch in the bounded queue
        S-->>W: payload
        W->>C: put with this row's TTL
        W-->>V: 200, 1-7 ms
    end
```

</details>

<sub>The Next.js source tree and the Worker share one catalogue, one playback registry and one set of formatters. There is no second copy to drift.</sub>

<br/>

<div align="center">
<img src="docs/readme/divider.svg" width="100%" alt=""/>
</div>

<div align="center">

## Numbers, measured

</div>

<img src="docs/readme/cpu.svg" width="100%" alt="Bar chart of measured CPU per Worker invocation against the 10 millisecond limit"/>

<table>
<tr><th align="left">Metric</th><th align="left" width="170">Result</th><th align="left">How it was taken</th></tr>
<tr><td>Tests</td><td><b>514 / 514</b></td><td><code>vitest run</code> — 52 files, green on 7 Dec 2026</td></tr>
<tr><td>API surface</td><td><b>41 route files</b></td><td>75-endpoint sweep on the deployed Worker, zero 5xx</td></tr>
<tr><td>Routes</td><td><b>35 concrete routes</b></td><td>Desktop and mobile sweep, no page errors, no horizontal overflow</td></tr>
<tr><td>Static payload</td><td><b>4,857 files</b></td><td>714 KiB upload, 198 KiB gzipped, served from the CDN</td></tr>
<tr><td>Runtime env vars</td><td><b>8</b></td><td>Down from 140 — providers are code now, not configuration</td></tr>
<tr><td>Home cold miss</td><td><b>31–64 ms → gone</b></td><td>Twelve parallel row invocations, each 1–7 ms, cached per row</td></tr>
</table>

<sub><b>Not claimed:</b> the CPU chart is a sample set, not a percentile. <code>/api/live</code> and a fresh <code>/api/f1/standings</code> are still above 10 ms on a miss — the free plan tolerates them, but does not guarantee them. That is why the caching work, not the micro-optimisation, is what moves the needle.</sub>

<br/>

<div align="center">
<img src="docs/readme/divider.svg" width="100%" alt=""/>
</div>

<div align="center">

## Every screen

</div>

<table>
<tr>
<td width="50%"><img src="docs/readme/trailers.webp" alt="Trailers feed with topic filters and inline playback"/></td>
<td width="50%"><img src="docs/readme/games.webp" alt="Games directory with search, filters and platform badges"/></td>
</tr>
<tr>
<td align="center"><b>🎞 Trailers</b><br/><sub>Topics · instant search · player in the card</sub></td>
<td align="center"><b>🎮 Games</b><br/><sub>Auto-synced directory · instant-play filter · no installs</sub></td>
</tr>
</table>

<div align="center">

<img src="docs/readme/mobile.gif" width="42%" alt="Mobile tour: home, movies, Formula 1 and cricket"/>

<br/>

<sub><b>📱 The same design system, retuned.</b> One poster ratio, one glass surface, one accent scope per section — the catalogue reads red, games gold, sport keeps its own colours.</sub>

</div>

<sub>Also in the build: OTT directory, watchlist and history, collections, notifications, preferences, release-day alerts, FAQ, DMCA and terms. Search is debounced and server-backed with recent-search chips. The SPA keeps its shell mounted across navigation and shows route-shaped skeletons instead of a full-screen spinner.</sub>

<br/>

<div align="center">
<img src="docs/readme/divider.svg" width="100%" alt=""/>
</div>

<div align="center">

## Quick start

</div>

```bash
npm install
npm run dev
```

Open **http://localhost:3000** — the whole product runs offline against a bundled catalogue, playback included. No keys, no database.

To run what production actually runs — the Worker plus the static SPA:

```bash
npm ci
npm run build:cf    # Worker + static SPA
npm run dev:cf      # build the Worker, then wrangler dev
```

<details>
<summary><b>🔑 Optional integrations</b> (live metadata, accounts, subtitles, community)</summary>

<br/>

```bash
cp .env.local.example .env.local
```

```dotenv
# Live metadata — v3 API key or v4 read-access token, detected automatically
TMDB_API_KEY=

# Accounts, watchlist sync and playback history
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=

# Moctale community reviews and the trailer feed (server-side session cookie)
MOCTALE_COOKIE=

# Subtitle search, plus download with the two credentials
OPENSUBTITLES_API_KEY=
OPENSUBTITLES_USERNAME=
OPENSUBTITLES_PASSWORD=
```

Each block is independent. Apply `supabase/migrations/0001_init.sql` for the schema and RLS. Behind a proxy or CDN, set `SITE_URL` — see [`docs/deployment.md`](docs/deployment.md). `MOCTALE_COOKIE` must be the entire `Cookie` request header from a signed-in `www.moctale.in` request, never a single cookie value; it stays server-side.

</details>

<br/>

<div align="center">
<img src="docs/readme/divider.svg" width="100%" alt=""/>
</div>

<div align="center">

## Docs

<table>
<tr>
<td align="center" width="180"><a href="CLOUDFLARE_MIGRATION_STATUS.md"><b>Cloudflare migration</b></a><br/><sub>parity, CPU, relay, defects</sub></td>
<td align="center" width="180"><a href="PROGRESS.md"><b>PROGRESS.md</b></a><br/><sub>the project's source of truth</sub></td>
<td align="center" width="180"><a href="docs/deployment.md"><b>Deployment</b></a><br/><sub>Cloudflare · proxy · SITE_URL</sub></td>
<td align="center" width="180"><a href="docs/cricket.md"><b>Cricket data</b></a><br/><sub>feeds · routes · player</sub></td>
<td align="center" width="180"><a href="docs/video-provider-setup.md"><b>Video providers</b></a><br/><sub>slots · priority · fallback</sub></td>
</tr>
</table>

<br/>

<sub>This product uses the TMDB API but is not endorsed or certified by TMDB. Reelhouse hosts no video files: playback is a shell around third-party players, and the cricket route re-serves a first-party player around a source's own manifest. Availability is the source's.</sub>

<br/>

<img src="docs/readme/divider.svg" width="60%" alt=""/>

</div>
