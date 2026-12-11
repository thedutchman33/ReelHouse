import "server-only";

import type { MediaType } from "@/types";
import { isRestrictedMedia } from "@/lib/content-restrictions";
import { orderProviders } from "./playback/manager";
import {
  isSlotConfigured,
  readProviderSlots,
  slotUnavailableReason,
  templateFor,
} from "./playback/registry";
import type {
  PlaybackCandidate,
  PlaybackPlan,
  ProviderDescriptor,
} from "./playback/types";

// ---------------------------------------------------------------------------
// Playback plan (external provider catalogue).
//
// The rest of the app NEVER talks to a streaming source directly — it asks this
// module for a plan, and the client container frames whichever provider is
// selected. Provider URLs and configuration live in the checked-in catalogue
// (src/config/video-providers.ts, normalized by src/lib/playback/registry.ts) —
// never in a page or component.
//
// `providers` is exactly what the provider selector lists: the catalogue entries
// that serve this media type and nothing else, so the UI can never advertise a
// provider that cannot play this title.
//
// Reelhouse renders no player of its own: every candidate is an `embed`, and the
// provider owns its player UI inside the frame. A plan with no candidate is
// handled by the watch page's unavailable state.
// ---------------------------------------------------------------------------

/** Descriptor + optional candidate for one configurable slot. */
function describeSlot(
  config: ReturnType<typeof readProviderSlots>[number],
  type: MediaType,
  opts?: PlaybackPlanOptions
): { provider: ProviderDescriptor; candidate: PlaybackCandidate | null } {
  const reason = slotUnavailableReason(config, type);
  const provider: ProviderDescriptor = {
    id: config.id,
    displayName: config.displayName,
    priority: config.priority,
    capabilities: config.capabilities,
    available: reason === null,
    ...(reason === null ? {} : { unavailableReason: reason }),
  };
  // Anime id-space gating: TMDB-based anime templates ({tmdbId}) are
  // unavailable when the title has no TMDB match; movie-format anime ride
  // the provider's MOVIE endpoint with the resolved TMDB movie id.
  let urlTemplate = templateFor(config, type);
  if (type === "anime" && opts) {
    if (opts.animeMovie) {
      if (config.movieUrlTemplate && opts.animeTmdbId) {
        urlTemplate = config.movieUrlTemplate.replace(/\{id\}/g, "{tmdbId}");
      } else {
        urlTemplate = null;
      }
    } else if (urlTemplate && /\{tmdbId\}/.test(urlTemplate) && !opts.animeTmdbId) {
      urlTemplate = null;
    }
  }
  const unavailable =
    reason !== null
      ? reason
      : urlTemplate === null
        ? "No TMDB match for this anime"
        : null;
  return {
    provider:
      unavailable && unavailable !== reason
        ? { ...provider, available: false, unavailableReason: unavailable }
        : provider,
    candidate:
      reason === null && urlTemplate
        ? {
            provider,
            surface: {
              kind: "embed",
              urlTemplate,
              // The embed surface accepts progress messages only from these
              // origins (plus this page's own, for same-origin templates).
              ...(config.messageOrigins.length
                ? { allowedOrigins: config.messageOrigins }
                : {}),
            },
          }
        : null,
  };
}

/**
 * Everything needed to play one title/episode: the configured providers (ordered
 * by priority, including unavailable ones so the selector can explain them) and
 * every playable candidate.
 */
export interface PlaybackPlanOptions {
  /** Anime films ride the provider's MOVIE endpoint with the TMDB movie id. */
  animeMovie?: boolean;
  /** The anime's resolved TMDB id (null when no match) — gates {tmdbId}
      templates so a provider never embeds the wrong catalog. */
  animeTmdbId?: number | null;
}

export async function getPlaybackPlan(
  type: MediaType,
  tmdbId: number,
  season?: number,
  episode?: number,
  opts?: PlaybackPlanOptions
): Promise<PlaybackPlan> {
  // No plan at all for a restricted title: an empty result cannot leak a
  // provider descriptor or an embed template that would resolve its playback.
  if (isRestrictedMedia(type, tmdbId)) return { providers: [], candidates: [] };

  const providers: ProviderDescriptor[] = [];
  const candidates: PlaybackCandidate[] = [];

  for (const config of readProviderSlots()) {
    // An entirely untouched slot stays out of the UI; a slot the owner has
    // started configuring shows up (disabled, with the reason) so a mistake is
    // visible rather than silent.
    if (!isSlotConfigured(config) && !config.configError) continue;
    const { provider, candidate } = describeSlot(config, type, opts);
    // The selector lists only servers that actually serve this media type — a
    // TV-only slot must not appear on a movie watch page.
    if (!config.capabilities.supportedMediaTypes.includes(type)) continue;
    providers.push(provider);
    if (candidate) candidates.push(candidate);
  }

  return {
    providers: orderProviders(providers),
    candidates: candidates.sort(
      (a, b) =>
        a.provider.priority - b.provider.priority ||
        (a.provider.id < b.provider.id ? -1 : 1)
    ),
  };
}
