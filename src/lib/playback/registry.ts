import "server-only";

import { VIDEO_PROVIDERS, type VideoProviderConfig } from "@/config/video-providers";
import type { MediaType } from "@/types";
import { expandTemplate } from "./manager";
import type { ProviderCapabilities, ProviderSlotConfig } from "./types";

// ---------------------------------------------------------------------------
// Video provider registry (server-only).
//
// The catalogue itself lives in src/config/video-providers.ts as plain
// TypeScript. This module turns each entry into the normalized slot shape the
// rest of the app consumes, and is the ONLY place a provider template may be
// rejected. It reads no environment variables: Cloudflare Workers cap how many
// env bindings a deployment may hold, and these player endpoints are public.
//
// Per entry (all fields except slot/name/priority optional):
//   name              display name
//   enabled           false disables without removing (default: enabled)
//   priority          integer, lower first   (default: slot * 10)
//   movieUrl          movie player URL template
//   tvUrl             TV player URL template
//   animeUrl          anime player URL template
//   mediaTypes        narrows what the provider serves (default: derived
//                     from the templates)
//   reportsProgress   provider documents progress events (default off)
//   reportsFailure    provider documents a reliable failure signal — gates
//                     automatic fallback (default off)
//   postMessageOrigins extra redirect origins for the embed allowlist
//
// There are deliberately NO api-key / token / auth fields. A future provider
// gets those only if its own documentation actually requires them, and they stay
// server-side. See docs/video-provider-setup.md.
//
// Secret hygiene: this module never logs a value, and the descriptors it feeds
// to the client carry no credential. An embed URL is by nature visible to the
// browser, so a template must never contain a secret — that constraint is
// documented for the operator; it cannot be enforced here.
// ---------------------------------------------------------------------------

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function parseMediaTypes(
  value: readonly string[] | undefined
): MediaType[] | null {
  if (!value) return null;
  const types = value
    .map((t) => t.trim().toLowerCase())
    .filter((t): t is MediaType => t === "movie" || t === "tv" || t === "anime");
  return types.length ? [...new Set(types)] : null;
}

/**
 * Whether a template can be served to an iframe safely.
 *
 * Accepts a same-origin absolute path (`/...`) or an `https:` URL — plus plain
 * `http:` on localhost, so a provider can be trialled against a local sandbox
 * during development. Everything else is rejected, which is what keeps a
 * `javascript:` / `data:` template out of a frame `src`.
 *
 * The template is expanded with placeholder values first, so a token inside the
 * origin cannot hide an unsafe scheme.
 */
export function isSafePlayerUrlTemplate(
  template: string,
  { allowInsecureLocalhost = process.env.NODE_ENV !== "production" } = {}
): boolean {
  const probe = expandTemplate(template, { id: 1, season: 1, episode: 1 }).trim();
  if (!probe) return false;
  // Same-origin absolute path (the built-in surface and the embed test fixture
  // both use this). Reject `//host`,
  // which is protocol-relative and therefore cross-origin.
  if (probe.startsWith("/")) return !probe.startsWith("//");
  let url: URL;
  try {
    url = new URL(probe);
  } catch {
    return false;
  }
  if (url.protocol === "https:") return true;
  if (
    allowInsecureLocalhost &&
    url.protocol === "http:" &&
    (url.hostname === "localhost" || url.hostname === "127.0.0.1")
  ) {
    return true;
  }
  return false;
}

/**
 * Origins this slot's player may post from, used by the embed surface's
 * postMessage allowlist.
 *
 * Derived from the templates actually configured (a same-origin path has no
 * separate origin and is handled client-side as "this page's origin"), plus any
 * documented redirect hosts in `postMessageOrigins`. `www.` variants are added
 * because hosted players redirect to them (`vidy.st` → `www.vidy.st`).
 *
 * An allowlist cannot be exact for a provider that keeps rotating domains, so a
 * provider that posts from an unlisted origin is a configuration change, not a
 * code change: add the origin to `postMessageOrigins`.
 */
function messageOriginsFor(
  templates: readonly (string | null)[],
  extra: readonly string[] | undefined
): string[] {
  const origins = new Set<string>();

  for (const template of templates) {
    if (!template) continue;
    const probe = expandTemplate(template, { id: 1, season: 1, episode: 1 }).trim();
    if (!probe || probe.startsWith("/")) continue;
    try {
      const url = new URL(probe);
      if (url.protocol === "https:") origins.add(url.origin);
    } catch {
      // isSafePlayerUrlTemplate() already reports a malformed template.
    }
  }

  for (const raw of extra ?? []) {
    try {
      const url = new URL(raw);
      if (url.protocol === "https:") origins.add(url.origin);
    } catch {
      // A malformed extra origin is simply not allowed; the template remains.
    }
  }

  for (const origin of [...origins]) {
    try {
      const url = new URL(origin);
      if (!url.hostname.startsWith("www.")) {
        origins.add(`${url.protocol}//www.${url.host}`);
      }
    } catch {
      // Unreachable: every entry above came from a parsed URL.
    }
  }

  return [...origins];
}

function readCapabilities(
  config: VideoProviderConfig,
  movieUrlTemplate: string | null,
  tvUrlTemplate: string | null,
  animeUrlTemplate: string | null
): ProviderCapabilities {
  // Default the supported types to whatever templates the operator actually
  // provided, so a movie-only provider needs no extra field.
  const derived: MediaType[] = [];
  if (movieUrlTemplate) derived.push("movie");
  if (tvUrlTemplate) derived.push("tv");
  if (animeUrlTemplate) derived.push("anime");

  return {
    canReportProgress: config.reportsProgress === true,
    canReportFailure: config.reportsFailure === true,
    supportedMediaTypes: parseMediaTypes(config.mediaTypes) ?? derived,
  };
}

function readSlot(config: VideoProviderConfig): ProviderSlotConfig {
  const rawMovie = text(config.movieUrl) ?? null;
  const rawTv = text(config.tvUrl) ?? null;
  const rawAnime = text(config.animeUrl) ?? null;

  // Drop (and report) any template we would refuse to put in a frame src,
  // rather than silently rendering something unsafe.
  const rejected: string[] = [];
  const movieUrlTemplate =
    rawMovie && !isSafePlayerUrlTemplate(rawMovie)
      ? (rejected.push("movieUrl"), null)
      : rawMovie;
  const tvUrlTemplate =
    rawTv && !isSafePlayerUrlTemplate(rawTv)
      ? (rejected.push("tvUrl"), null)
      : rawTv;
  const animeUrlTemplate =
    rawAnime && !isSafePlayerUrlTemplate(rawAnime)
      ? (rejected.push("animeUrl"), null)
      : rawAnime;

  const slot = config.slot;
  const priority =
    typeof config.priority === "number" && Number.isFinite(config.priority)
      ? config.priority
      : slot * 10;

  return {
    slot,
    id: `provider-${slot}`,
    displayName: text(config.name) ?? `Provider ${slot}`,
    // Being listed in the catalogue is the intent to use it; `enabled: false`
    // is the explicit opt-out.
    enabled: config.enabled !== false,
    priority,
    movieUrlTemplate,
    tvUrlTemplate,
    animeUrlTemplate,
    capabilities: readCapabilities(
      config,
      movieUrlTemplate,
      tvUrlTemplate,
      animeUrlTemplate
    ),
    messageOrigins: messageOriginsFor(
      [movieUrlTemplate, tvUrlTemplate, animeUrlTemplate],
      config.postMessageOrigins
    ),
    ...(rejected.length
      ? {
          configError: `${rejected.join(" and ")} must be an https:// URL or a same-origin /path`,
        }
      : {}),
  };
}

/**
 * Normalized slots, in catalogue order. Never throws.
 *
 * `configs` is injectable so tests can exercise defaults and validation against
 * synthetic entries; production always reads the checked-in catalogue.
 */
export function readProviderSlots(
  configs: readonly VideoProviderConfig[] = VIDEO_PROVIDERS
): ProviderSlotConfig[] {
  return configs.map(readSlot);
}

/** True when the slot has any operator configuration at all. */
export function isSlotConfigured(config: ProviderSlotConfig): boolean {
  return Boolean(
    config.enabled ||
      config.movieUrlTemplate ||
      config.tvUrlTemplate ||
      config.animeUrlTemplate
  );
}

/** The URL template for a media type, or null when that type is unconfigured. */
export function templateFor(
  config: ProviderSlotConfig,
  mediaType: MediaType
): string | null {
  if (mediaType === "tv") return config.tvUrlTemplate;
  if (mediaType === "anime") return config.animeUrlTemplate;
  return config.movieUrlTemplate;
}

/**
 * Why a slot cannot serve this media type, or null when it can.
 * Returned verbatim to the selector as a disabled-row explanation.
 */
export function slotUnavailableReason(
  config: ProviderSlotConfig,
  mediaType: MediaType
): string | null {
  const label =
    mediaType === "tv" ? "TV" : mediaType === "anime" ? "anime" : "movies";
  if (config.configError) return config.configError;
  if (!isSlotConfigured(config)) return "Not configured";
  if (!config.enabled) return "Disabled";
  if (!templateFor(config, mediaType)) {
    const urlLabel =
      mediaType === "tv" ? "TV" : mediaType === "anime" ? "anime" : "movie";
    return `No ${urlLabel} player URL set`;
  }
  if (!config.capabilities.supportedMediaTypes.includes(mediaType)) {
    return `Not configured for ${label}`;
  }
  return null;
}

/**
 * Boolean/count summary for the startup configuration report. Reports how many
 * catalogue entries are configured and how many are enabled — never a value.
 * (The counts come from the checked-in catalogue, so they are stable across
 * deployments; this remains useful as a sanity check that the catalogue loaded.)
 */
export function describePlaybackSlots(): {
  configuredSlots: number;
  enabledSlots: number;
} {
  const slots = readProviderSlots();
  return {
    configuredSlots: slots.filter(isSlotConfigured).length,
    enabledSlots: slots.filter((s) => s.enabled).length,
  };
}
