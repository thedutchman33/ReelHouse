# Video provider setup

How the player catalogue works, how to add or retire a provider, and how to test
it. The catalogue is a checked-in TypeScript file — not environment variables —
and both the original Next.js app and the Cloudflare Worker read the same one.

---

## Before you start: the rules that keep this legal and safe

1. **Only embed providers you are allowed to embed.** ReelHouse does not
   authorize anything by listing it.
2. **The URL template is public.** It becomes an `iframe src`, so never put a
   credential in it. (`GD Mirror`'s `key` parameter is GD Mirror's own public
   embed token, which their player requires — it is not a ReelHouse secret.)
3. **A template must be `https://` or a same-origin `/path`.** Anything else —
   `javascript:`, `data:`, protocol-relative `//host` — is rejected and reported
   in the picker instead of being loaded.
4. **Do not invent capabilities.** Set `reportsProgress` / `reportsFailure` only
   when the provider documents them. The app behaves correctly with them off.
5. **Do not wire ReelHouse to unauthorized streams, scrapers, or
   DRM-circumvention endpoints** (PRD §3 "Does Not Ship").

---

## 1. Where the configuration lives

```
src/config/video-providers.ts
```

The file exports `VIDEO_PROVIDERS`, an array of entries. Each entry is compiled by
`src/lib/playback/registry.ts` into the normalized slot the app consumes, and the
Cloudflare Worker's `/api/watch-plan` endpoint calls that same registry — there is
exactly one catalogue, so the two runtimes cannot drift.

Why not env vars? Cloudflare Workers cap how many environment bindings a
deployment may hold, and these player URLs are public once framed. The numbered
`VIDEO_PROVIDER_N_*` variables have been removed; the checked-in file ships with
the Worker bundle and costs zero bindings.

### Entry fields

| Field | Meaning | Required |
| --- | --- | --- |
| `slot` | Stable 1-based number; the selection id is `provider-<slot>` | yes |
| `name` | Display name in the provider picker | yes |
| `priority` | Integer, **lower is preferred** | yes |
| `movieUrl` | Movie player URL template | no |
| `tvUrl` | TV player URL template | no |
| `animeUrl` | Anime player URL template | no |
| `mediaTypes` | Narrows `movie` / `tv` / `anime`; defaults to the templates you set | no |
| `enabled` | `false` keeps the entry visible but unselectable; omitted means enabled | no |
| `reportsProgress` | The provider **documents** playback progress events | no |
| `reportsFailure` | The provider **documents** a reliable failure signal | no |
| `postMessageOrigins` | Extra redirect origins for the progress-message allowlist | no |
| `note` | Why a disabled entry cannot be selected | no |

There are deliberately **no API-key / token / auth fields**. Add one only if the
provider's documentation actually requires it, keep it server-side, and never put
it in a URL template.

The `video-provider-setup.md` guide you are reading is the only place that
describes the schema; the code comment at the top of the config file repeats the
short version.

---

## 2. Provider name

```ts
{
  slot: 1,
  name: "Example Player",
  priority: 40,
  movieUrl: "https://player.example.com/embed/movie/{id}",
}
```

The name is the label in the picker and under the title on the playback screen.
It is cosmetic — nothing depends on it.

---

## 3. Movie URL template

Take the movie embed URL from the provider's documentation and replace the media
id with the token `{id}`:

```ts
movieUrl: "https://player.example.com/embed/movie/{id}",
```

Query-string style works identically — you write the whole URL, so any shape the
provider documents is supported:

```ts
movieUrl: "https://player.example.com/embed?type=movie&id={id}&autoplay=1",
```

ReelHouse assumes **nothing** about the URL shape. Extra provider options
(autoplay, theme, language, …) simply stay in the template.

---

## 4. TV URL template

Same idea, with the season and episode tokens:

```ts
tvUrl: "https://player.example.com/embed/tv/{id}/{season}/{episode}",
```

or

```ts
tvUrl: "https://player.example.com/embed?type=tv&id={id}&s={season}&e={episode}",
```

An entry can serve movies only, TV only, or both — set the URLs you have. Set
`mediaTypes` only when you need to narrow what the templates imply:

```ts
mediaTypes: ["tv"], // TV-only provider, even if other fields are present
```

**Provider-side Next Episode.** Some players hide their own Next control unless
the TV template asks for it. Those are ordinary URL options:

```ts
tvUrl:
  "https://vidy.st/tv/{id}/{season}/{episode}?autoplay=true&nextEpisode=true&autoplayNextEpisode=true&episodeSelector=true&overlay=true",
```

When the viewer uses that control, ReelHouse follows the season/episode the
player reports and updates the page URL, watch history, Continue Watching and the
episodes rail without reloading the frame. If a provider ignores these options,
ReelHouse's own **Next Episode** button in the control dock is the fallback.

---

## 5. How media / TMDB ids are mapped

`{id}` is replaced with the title's **TMDB id** (`media.tmdbId`) — the same id the
rest of ReelHouse already uses for metadata.

- Movie *Fight Club* → `{id}` → `550`
- Series *Game of Thrones* → `{id}` → `1399`

Anime templates use `{anilistId}` for the AniList id, and `{tmdbId}` for providers
whose anime endpoint is TMDB-based. `tmdbId` defaults to `id` for movie/TV.

If your provider keys on a different identifier (IMDb, an internal id), consult
its documentation: that is a genuine adapter change, not a configuration change.

Values are URI-encoded when substituted, so a template cannot be broken by an
unexpected value.

---

## 6. How season / episode values are mapped

`{season}` → the current season number, `{episode}` → the current episode number,
both 1-based, as TMDB numbers them.

- `…/tv/1399/2/5` → *Game of Thrones*, season 2, episode 5.

These tokens are only substituted for TV. If a template uses `{season}` or
`{episode}` for a movie, the token collapses to an empty string rather than
leaking a literal `{season}` into the request.

When the viewer picks a different episode, ReelHouse re-expands the same template
with the new numbers — the provider's player is simply re-pointed. It does **not**
reload the page and does **not** reset the saved position.

---

## 7. How to enable / disable a provider

```ts
enabled: false, // visible in the picker, greyed out, with "Disabled"
```

Omitted `enabled` means enabled: being listed is the intent. Behaviour:

- **Disabled (but configured)** → still listed in the picker, greyed out, with
  the reason `Disabled` (or its `note`).
- **Enabled with no URL for the current media type** → greyed out with
  `No TV player URL set` / `No movie player URL set`.
- **No configuration at all** → omitted entirely, so the picker can never
  advertise a provider that does not exist.
- **A rejected template** → listed, greyed out, with the reason — a mistake
  should be visible, not silent.

Edit the config file, then restart `npm run dev` (or redeploy) so the new bundle
is built.

---

## 8. How to set provider priority

```ts
priority: 5,
```

**Lower wins.** The highest-priority *playable* provider is the default; the rest
are listed in the same order. Ties are broken by provider id, so the order is
stable.

- The built-in player surface sits at priority `10000` and is not part of the
  picker, so any playable provider automatically takes over.
- The shipped catalogue uses 10 (VidBolt) through 140 (VidOut).

To make one entry the primary and another the first fallback, change their
`priority` values; no other field is involved.

---

## 9. Progress, failure flags, and the message allowlist

```ts
reportsProgress: true, // provider documents progress events
reportsFailure: true,  // provider documents a reliable failure signal
```

Both default to off, and only the second changes switching behaviour:

- A position is only recorded from what the framed player actually posts —
  through the bridge, or an adapter verified against the provider's contract. A
  provider that posts nothing records nothing: a fabricated position corrupts
  "Continue watching".
- `reportsFailure` off → **automatic fallback is off for that provider.** A
  failure surfaces as a retry/switch prompt instead. An embed that loaded but is
  blank is indistinguishable from a working one, so silently switching would be
  guesswork.

### Provider events

Adapters live in `src/lib/playback/adapters.ts` and are keyed by provider id
(`provider-1` … `provider-15`) or by the player's host. A provider with a
different private payload needs a small adapter — the function that turns its
message payload into ReelHouse's normalized signals.

#### ReelHouse embed bridge (works with any provider)

Every embed accepts one documented, namespaced schema, so a player — or a small
relay page you control in front of it — can report state without a
provider-specific adapter:

```js
// Inside the framed player: one message per event.
parent.postMessage(
  {
    source: "reelhouse-embed",
    type: "progress",
    currentTime: video.currentTime,
    duration: video.duration,
  },
  "https://your-reelhouse-origin"
);
```

| `type` | Payload | Effect |
| --- | --- | --- |
| `ready` | — | clears the loading state |
| `progress` / `timeupdate` | `currentTime`, `duration` (seconds) | saves the resumable position (throttled) |
| `episode` | `season`, `episode` (positive integers) | moves watch history, Continue Watching, the URL and the episodes rail to the episode the provider's own **Next Episode** started — without reloading the frame |
| `ended` | — | marks the episode finished and lets autoplay advance |
| `error` | `message?` | failure signal (auto-fallback still needs `reportsFailure`) |

### Origin allowlist

Mirroring how 7reels pins its player hosts, a message is accepted only when BOTH
checks pass:

1. it came from **this frame's window** (one embed cannot speak for another), and
2. `event.origin` is in the provider's allowlist.

The server derives that list from the provider's own movie/TV/anime template
origins, plus any `postMessageOrigins` you list, plus their `www.` variants. A
provider that redirects between its own domains keeps working as long as both are
covered:

```ts
postMessageOrigins: ["https://vidfast.pro"], // template host is vidfast.vc
```

If a provider starts posting from a new origin, its progress silently stops being
recorded: add that origin to `postMessageOrigins` rather than loosening the check.

---

## 10. Worked example

A hypothetical licensed provider that serves both media types and documents
nothing about events:

```ts
{
  slot: 2,
  name: "Example Player",
  priority: 10,
  movieUrl: "https://player.example.com/embed/movie/{id}",
  tvUrl: "https://player.example.com/embed/tv/{id}/{season}/{episode}",
  mediaTypes: ["movie", "tv"],
  // reportsProgress / reportsFailure intentionally left off.
},
```

Rebuild/restart. Open any title: "Example Player" is now the default and the only
entry in the picker — it lists **only** catalogue entries that serve the current
media type.

---

## 11. How to test a movie

1. `npm run dev`
2. Open a movie's detail page and press play (or `/watch/movie/<tmdbId>`).
3. Expected: the top bar shows the title and provider name, the picker shows the
   provider selected, and the provider's player renders in the frame.
4. DevTools → Elements → `<iframe src>` should be your template with `{id}`
   replaced by the TMDB id.

ReelHouse adds **no** play/pause/seek/volume/quality/fullscreen/subtitle controls
on an embed provider — those belong to the provider inside the frame. Only the
surrounding chrome (back, title, picker, episodes) is ReelHouse's.

## 12. How to test a TV episode

1. Open `/watch/tv/<tmdbId>?s=2&e=5` (or use the Episodes button).
2. Expected: the top bar reads `Title · S2:E5`, and the frame URL carries season
   `2` and episode `5` in the positions your template specifies.
3. Pick another episode. Expected: the frame re-points, the URL becomes
   `?s=…&e=…`, and no page reload occurs.

## 13. How to test provider switching

1. The shipped catalogue has 14 entries, so switching is always available.
2. Click the provider pill in the top bar → the picker lists every entry for the
   media type in priority order. Unavailable ones are greyed out with a reason.
3. Pick another provider. Expected: title, season/episode, saved position and
   watch history are unchanged. Progress is stored per media/episode, never per
   provider.

## 14. How to test automatic fallback

Automatic fallback only triggers for a provider that declares `reportsFailure`,
so testing it needs a provider that fails on demand. ReelHouse bundles an embed
**test fixture** — a same-origin page at `public/media/mock-embed/player.html`
that stands in for an external provider and reports a failure when you pass
`fail=1`. It is a test fixture, not a real provider.

Add two temporary entries (or temporarily repoint two shipped ones):

```ts
{
  slot: 5,
  name: "Fallback Test Source",
  priority: 1,
  movieUrl: "/media/mock-embed/player.html?type=movie&id={id}&fail=1",
  tvUrl: "/media/mock-embed/player.html?type=tv&id={id}&season={season}&episode={episode}&fail=1",
  reportsFailure: true,
},
{
  slot: 1,
  name: "Working Source",
  priority: 10,
  movieUrl: "/media/mock-embed/player.html?type=movie&id={id}",
  tvUrl: "/media/mock-embed/player.html?type=tv&id={id}&season={season}&episode={episode}",
},
```

1. `npm run dev`, then open any title.
2. Expected: "Fallback Test Source" is picked first, reports a failure a moment
   after load, ReelHouse switches to the next playable provider automatically, and
   a short notice names both.
3. Expected also: it does **not** loop. When nothing is left, the error state
   appears with **Try again** and (when there is one) **Switch provider**.
4. Remove the temporary entries when done.

To verify the other half of the rule, drop `reportsFailure` from the failing
entry. Expected: no automatic switch; the error state appears instead.

The selection rules are unit-tested with no real provider connected:

```bash
npm run test          # src/lib/__tests__/playback-manager.test.ts
                      # src/lib/__tests__/playback-progress.test.ts
```

---

## 15. Troubleshooting a provider that does not load

**The provider is not in the picker at all**
- The entry is missing, or its `mediaTypes` excludes this media type.
- You edited the config without rebuilding. Restart `npm run dev`.

**It is greyed out, and the reason says…**
- `Not configured` → no URLs and no explicit enablement for this entry.
- `Disabled` → the entry has `enabled: false`.
- `No movie player URL set` / `No TV player URL set` → that media type has no
  template. Add it, or accept that the entry is single-type.
- `Not configured for movies` / `Not configured for TV` → `mediaTypes` excludes
  it. Either add the type or remove `mediaTypes` (it then follows your URLs).
- `movieUrl must be an https:// URL or a same-origin /path` (or the same message
  naming `tvUrl` / `animeUrl`) → that template was rejected. Check the scheme:
  `https://` (or a leading `/`), no protocol-relative `//host`, no `javascript:`
  / `data:`.

**It is selected, but the frame stays on the loading state and then errors**
- Read the real URL first: DevTools → Elements → `<iframe src>`. Copy it into a
  new tab. If it fails there too, the problem is the URL or the provider.
- Wrong token positions are the most common cause — e.g. `{season}`/`{episode}`
  swapped, or `{id}` in a path segment the provider expects as a query parameter.
- ReelHouse gives the frame **15 seconds** to load a document. Past that it
  reports a timeout (and may switch only if `reportsFailure` is on).
- `X-Frame-Options` or a `frame-ancestors` directive from the provider means that
  provider does not permit embedding at your origin.

**It works locally but not in production**
- The Content-Security-Policy in `next.config.mjs` is **report-only**, but its
  `frame-src` allowlist covers the configured catalogue hosts and F1 servers. When
  the policy is enforced, a new host must be added there too.
- `http://localhost` templates are accepted in development only; production
  requires `https://`.

**Progress is not being recorded**
- Only what the provider posts can be recorded: an adapter for its contract, or
  the bridge (§9).
- A provider that redirects to a host missing from `postMessageOrigins` has its
  messages dropped by the origin allowlist. Add the origin.

**"Playback unavailable" with no picker**
- This appears only when no surface can serve the media type. Check the server
  console and that `public/media/` still contains the bundled clip files.

---

## 16. What you should never have to change

For a normal provider activation, you edit `src/config/video-providers.ts` and
nothing else. In particular you should not need to touch:

- `src/components/player/*` — ReelHouse's own built-in player (the native
  surface). An external provider supplies its own complete player UI.
- `src/lib/playback/manager.ts` — the selection rules (priority, enable/disable,
  manual switch, fallback), all unit-tested.
- `src/lib/library.ts`, the Supabase APIs, or the migrations — progress is
  provider-independent.
- `src/proxy.ts` — unrelated to playback.

The legitimate code changes are an **adapter** (§9) when a provider documents its
events, and a **CSP `frame-src` entry** when the policy is enforced (§15).

---

## 17. Formula 1 servers (config file)

Formula 1 servers live in `src/config/f1-servers.ts`, the same design as the video
catalogue. Each entry is `{ id, name, url, priority, enabled?, note? }`. The first
enabled entry in priority order is the default on `/watch/f1`; every entry is
listed in the Servers panel, and `enabled: false` keeps a dead server visible but
not selectable (the `note` becomes its tooltip).

```ts
{
  id: "my-f1-server",             // unique, stable
  name: "My F1 Server",           // what the Servers panel shows
  url: "https://example.com/f1",  // https:// or a same-origin /path
  priority: 400,                  // lower = earlier
},
```

The "FlyEmbed Auto" entry points at the same-origin resolver
`/api/f1/flyembed`, which reads FlyEmbed's feed and picks the current F1 event.
FlyEmbed rotates domains when a host gets blocked, so the resolver accepts any
HTTPS `flyembed.<tld>` / `www.flyembed.<tld>` host rather than one pinned domain.
Keep the `frame-src` list in `next.config.mjs` in sync when a new domain appears.

Movie/TV/anime plans are unaffected: F1 entries are only read by
`src/lib/f1-playback.ts` and never enter the video provider plan.

## 18. Cricket servers (config file, sanitized embed)

Cricket servers live in `src/config/cricket-servers.ts`, not in the video
catalogue. Each entry carries `id`, `name`, `url`, `language`, `priority` and an
optional `enabled` / `mediaTypes` guard:

```ts
{
  id: "cricket-1",
  name: "Sony Liv - HIN",
  url: "https://example.com/live",
  language: "Hindi",
  priority: 1,
},
```

`enabled` defaults to on (a supplied URL is the intent) and lower `priority` comes
first. An entry with a missing/unsafe URL stays visible but cannot be selected, so
a typo is visible rather than silent. See `docs/cricket.md` for the full list and
the proxy's player/sanitizer behaviour.

`/watch/cricket` frames the same-origin `/api/cricket/embed?url=…`, never the
source page directly. The route fetches only configured origins (plus the known
nested `newball.pages.dev` / `dekhobhai.pages.dev` players) and serves either the
first-party player, a first-party frame around a nested player page, or the
sanitized third-party page under `sandbox allow-scripts`.

To test:

1. `npm run dev`
2. Open `/cricket` and click **Watch Live** during the live window (or open
   `/watch/cricket` directly).
3. Expected: no Telegram dialog, no "DISABLE SANDBOX" screen, and all ten servers
   in the picker. Switching re-points the iframe without a page reload.
4. If a server shows the player's error line, the source's token endpoint has
   probably rotated; a 403 from the stream CDN is upstream, not the proxy.

Movie/TV/anime plans never read this catalogue, and cricket never falls back to
the bundled sample clips.
