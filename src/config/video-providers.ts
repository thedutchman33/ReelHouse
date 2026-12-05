import type { ProviderSlotNumber } from "@/lib/playback/types";

// ---------------------------------------------------------------------------
// Video provider catalogue.
//
// This is a plain TypeScript config, NOT an environment file, and it is read
// only by server code (src/lib/playback/registry.ts). It replaces the numbered
// `VIDEO_PROVIDER_N_*` environment variables: Cloudflare Workers have a hard
// cap on the number of environment variables a deployment can hold, and these
// are public player endpoints — every URL is visible in the browser as soon as
// it is framed, so there is nothing secret to keep in an env binding.
//
// To add a provider: append an entry with the next unused `slot`. To retire one
// without losing it from the Servers panel, set `enabled: false` and explain
// why in `note`. A change here needs a rebuild, the same as editing an env var.
//
// NEVER put a credential in this file. A template is expanded into an iframe
// `src`, so anything in it is public. (`GD Mirror`'s `key` query parameter is
// the provider's own public embed token, which their player requires in the
// URL — it is not a ReelHouse secret.)
// ---------------------------------------------------------------------------

/** Media types a provider template can serve. */
export type VideoProviderMediaType = "movie" | "tv" | "anime";

export interface VideoProviderConfig {
  /**
   * Stable 1-based slot. The selection id is `provider-<slot>` and must never
   * be reused for a different service, or saved preferences would drift.
   */
  slot: ProviderSlotNumber;
  /** Name shown in the Servers panel. */
  name: string;
  /** Lower sorts first; also decides the default/fallback order. */
  priority: number;
  /** Omitted means enabled — being listed is the intent. */
  enabled?: boolean;
  /** Movie player URL template: `{id}` is the TMDB movie id. */
  movieUrl?: string;
  /** TV player URL template: `{id}`, `{season}`, `{episode}`. */
  tvUrl?: string;
  /** Anime player URL template: `{anilistId}` and/or `{tmdbId}`, `{episode}`. */
  animeUrl?: string;
  /**
   * Media types this provider is allowed to appear for. Omitted means "derive
   * from the templates above", which is what every current provider does.
   */
  mediaTypes?: readonly VideoProviderMediaType[];
  /** Provider documents progress events an adapter can read. Default off. */
  reportsProgress?: boolean;
  /** Provider documents a reliable failure signal. Default off. */
  reportsFailure?: boolean;
  /**
   * Extra origins this provider posts from after a redirect, beyond the hosts
   * of its own templates. Used by the embed surface's postMessage allowlist
   * (see src/components/playback/EmbedSurface.tsx); `www.` variants of every
   * allowed host are accepted automatically.
   */
  postMessageOrigins?: readonly string[];
  /** Why a disabled entry cannot be selected. */
  note?: string;
}

export const VIDEO_PROVIDERS = [
  {
    slot: 1,
    name: "Videasy",
    priority: 40,
    movieUrl: "https://vidy.st/movie/{id}?autoplay=true&overlay=true",
    tvUrl:
      "https://vidy.st/tv/{id}/{season}/{episode}?autoplay=true&nextEpisode=true&autoplayNextEpisode=true&episodeSelector=true&overlay=true",
    animeUrl: "https://vidy.st/anime/{anilistId}/{episode}",
    mediaTypes: ["movie", "tv", "anime"],
    // The player redirects between its own domains; it posts from the target.
    postMessageOrigins: ["https://www.vidy.st", "https://videasy.to"],
  },
  {
    slot: 2,
    name: "Filmu",
    priority: 30,
    movieUrl: "https://vidly.pro/movie/{id}",
    tvUrl: "https://vidly.pro/tv/{id}/{season}/{episode}",
    animeUrl: "https://vidly.pro/anime/{anilistId}/{episode}",
    mediaTypes: ["movie", "tv", "anime"],
  },
  {
    slot: 3,
    name: "VidRock",
    priority: 50,
    movieUrl: "https://vidrock.net/movie/{id}",
    tvUrl: "https://vidrock.net/tv/{id}/{season}/{episode}",
    mediaTypes: ["movie", "tv"],
  },
  {
    slot: 4,
    name: "VidLink",
    priority: 60,
    movieUrl: "https://vidlink.pro/movie/{id}",
    tvUrl: "https://vidlink.pro/tv/{id}/{season}/{episode}",
    animeUrl: "https://vidlink.pro/anime/{anilistId}/{episode}",
    mediaTypes: ["movie", "tv", "anime"],
  },
  {
    slot: 5,
    name: "VidBolt",
    priority: 10,
    movieUrl: "https://vidbolt.xyz/movie/{id}",
    tvUrl: "https://vidbolt.xyz/tv/{id}/{season}/{episode}",
    animeUrl: "https://vidbolt.xyz/anime/{anilistId}/{episode}",
    mediaTypes: ["movie", "tv", "anime"],
  },
  {
    slot: 6,
    name: "VsEmbed",
    priority: 80,
    movieUrl: "https://vidsrc.sh/embed/movie/{id}",
    tvUrl: "https://vidsrc.sh/embed/tv/{id}/{season}/{episode}",
    mediaTypes: ["movie", "tv"],
  },
  {
    slot: 7,
    name: "VidRift",
    priority: 20,
    movieUrl: "https://embed.vidrift.net/embed/movie/{id}",
    tvUrl: "https://embed.vidrift.net/embed/tv/{id}/{season}/{episode}",
    animeUrl: "https://embed.vidrift.net/embed/anilist/{anilistId}/{episode}",
    mediaTypes: ["movie", "tv", "anime"],
    // Same player, alternate domain.
    postMessageOrigins: ["https://embed.vidrift.in"],
  },
  {
    slot: 8,
    name: "VidReal",
    priority: 70,
    // TV only: the provider publishes no movie or anime endpoint.
    tvUrl: "https://vidreal.cc/embed/tv/{id}/{season}/{episode}",
    mediaTypes: ["tv"],
  },
  {
    slot: 9,
    name: "VidFast",
    priority: 90,
    movieUrl: "https://vidfast.vc/movie/{id}?autoPlay=true",
    tvUrl:
      "https://vidfast.vc/tv/{id}/{season}/{episode}?autoPlay=true&nextButton=true&autoNext=true",
    mediaTypes: ["movie", "tv"],
    // The player redirects between .vc and .pro; both post progress.
    postMessageOrigins: ["https://vidfast.pro"],
  },
  {
    slot: 10,
    name: "Vidcore",
    priority: 100,
    movieUrl: "https://vidcore.org/embed/movie/{id}",
    tvUrl: "https://vidcore.org/embed/tv/{id}/{season}/{episode}",
    mediaTypes: ["movie", "tv"],
  },
  {
    slot: 11,
    name: "VidNest",
    priority: 110,
    movieUrl: "https://vidnest.fun/movie/{id}",
    tvUrl: "https://vidnest.fun/tv/{id}/{season}/{episode}",
    animeUrl: "https://vidnest.fun/anime/{anilistId}/{episode}",
    mediaTypes: ["movie", "tv", "anime"],
  },
  {
    slot: 12,
    name: "Cineverse",
    priority: 120,
    movieUrl: "https://rozgarlelo.modiplay.xyz/embed/tmdb/movie?id={id}",
    tvUrl:
      "https://rozgarlelo.modiplay.xyz/embed/tmdb/tv?id={id}&s={season}&e={episode}",
    animeUrl:
      "https://rozgarlelo.modiplay.xyz/embed/tmdb/tv?id={tmdbId}&s=1&e={episode}",
    mediaTypes: ["movie", "tv", "anime"],
  },
  {
    slot: 13,
    name: "GD Mirror",
    priority: 130,
    // `key` is GD Mirror's public embed parameter, visible in the frame URL.
    movieUrl:
      "https://streams.iqsmartgames.com/embed/movie/{id}?key=e11a7debaaa4f5d25b671706ffe4d2acb56efbd4",
    tvUrl:
      "https://streams.iqsmartgames.com/embed/tv/{id}/{season}/{episode}?key=e11a7debaaa4f5d25b671706ffe4d2acb56efbd4",
    animeUrl:
      "https://streams.iqsmartgames.com/embed/tv/{tmdbId}/1/{episode}?key=e11a7debaaa4f5d25b671706ffe4d2acb56efbd4",
    mediaTypes: ["movie", "tv", "anime"],
  },
  {
    slot: 14,
    name: "VidOut",
    priority: 140,
    movieUrl: "https://vidout.pages.dev/movie/{id}",
    tvUrl: "https://vidout.pages.dev/tv/{id}/s{season}/e{episode}",
    animeUrl: "https://vidout.pages.dev/tv/{tmdbId}/s1/e{episode}",
    mediaTypes: ["movie", "tv", "anime"],
  },
] as const satisfies readonly VideoProviderConfig[];

/**
 * Compile-time guard against reusing a slot: `provider-<slot>` is the stable
 * selection id, so two entries sharing one would be indistinguishable in saved
 * preferences and in the plan.
 */
const _uniqueSlots: Set<ProviderSlotNumber> = new Set(
  VIDEO_PROVIDERS.map((provider) => provider.slot)
);
if (_uniqueSlots.size !== VIDEO_PROVIDERS.length) {
  throw new Error("VIDEO_PROVIDERS contains a duplicate slot number");
}
