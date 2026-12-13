import "server-only";

import { CRICKET_SERVERS, type CricketServerConfig } from "@/config/cricket-servers";
import { cricketEmbedHref, isCricketSourceShape } from "@/lib/cricket-embed";
import { orderProviders } from "@/lib/playback/manager";
import type {
  PlaybackCandidate,
  PlaybackPlan,
  ProviderCapabilities,
  ProviderDescriptor,
} from "@/lib/playback/types";

// ---------------------------------------------------------------------------
// Cricket playback plan.
//
// The server list is a checked-in TypeScript catalogue
// (src/config/cricket-servers.ts), the same design as the F1 list. It used to
// be read from numbered CRICKET_SERVER_N_* environment variables; those cost
// ten env bindings in a Cloudflare Workers deployment for public page URLs, so
// they have been replaced by the catalogue. Each entry carries:
//
//   id, name, url            selection identity and display name
//   priority                 lower first; first enabled is the default
//   enabled                  false keeps it visible but unselectable
//   mediaTypes               guard; must include "cricket"
//   language                 operator-facing note about the feed's audio
//
// An entry that cannot play stays in `providers` so a typo is visible in the
// Servers panel instead of silently disappearing. Only a safe, enabled URL
// becomes a candidate.
//
// The candidate URL is NEVER the source URL itself. It is the same-origin
// sanitizer route (src/app/api/cricket/embed/route.ts), which fetches the page
// server-side, removes the Telegram funnel/ad scripts and returns it under a
// sandbox. That is what makes the fix work for every visitor rather than only
// for browsers with a userscript installed.
// ---------------------------------------------------------------------------

export type { CricketServerConfig };

/**
 * Origins the configured pages embed in turn. dekhobhai/HIN wraps
 * newball/HIN1HD; tslinks/?id=… wraps a matcheslinkz player page. All of them
 * need to be proxied so the inner frame is resolved (and cleaned) too.
 * Configured server origins are added automatically.
 */
export const CRICKET_NESTED_ORIGINS = [
  "https://newball.pages.dev",
  "https://dekhobhai.pages.dev",
  "https://matcheslinkz.pages.dev",
] as const;

/**
 * Origins /api/cricket/embed may read CHANNEL DATA from. These are data
 * endpoints, not frameable sources: the JSON is fetched server-side and never
 * reaches the browser. Kept separate from the iframe allowlist so a JSON host
 * can never be framed as a player.
 */
export const CRICKET_CHANNEL_DATA_ORIGINS = new Set([
  "https://sonujson-v7.pages.dev",
  // tslinks/?id=… directory: maps a channel id to the player page to frame.
  "https://matcheslinkz.pages.dev",
  // matcheslinkz /adfree?id=… playlist: matches + CDN URLs + ClearKey pairs.
  "https://willow-api.hogix28221.workers.dev",
]);

/**
 * The iframe sandbox for every cricket embed.
 *
 * `allow-same-origin` is required: the protected player document is first-party
 * and ClearKey-encrypted, and Encrypted Media Extensions are refused on a unique
 * origin — both a `sandbox` attribute without it and the route's CSP `sandbox`
 * produce one. The sanitized third-party fallback is still isolated: that
 * response carries its own `sandbox allow-scripts` header, so this attribute can
 * only add restrictions, never lift them.
 */
export const CRICKET_EMBED_SANDBOX = "allow-scripts allow-same-origin";

const CRICKET_CAPABILITIES: ProviderCapabilities = {
  canReportProgress: false,
  canReportFailure: false,
  supportedMediaTypes: ["cricket"],
};

function text(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function mediaTypes(value: readonly string[] | undefined): string[] {
  return (value ?? [])
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * An absolute source URL we are willing to fetch and proxy.
 *
 * https:// only, plus http:// on localhost in development so a local fixture
 * server can be trialled. Credentials in the URL are rejected: the embed href
 * is visible in the page, so a URL must never carry a secret.
 */
export function isSafeCricketSourceUrl(
  raw: string,
  { allowInsecureLocalhost = process.env.NODE_ENV !== "production" } = {}
): boolean {
  if (!isCricketSourceShape(raw)) return false;
  const url = new URL(raw);
  if (url.protocol === "https:") return true;
  return (
    allowInsecureLocalhost &&
    (url.hostname === "localhost" ||
      url.hostname === "127.0.0.1" ||
      url.hostname === "[::1]")
  );
}

/**
 * Normalize the catalogue into the rows the Servers picker consumes. Entries
 * with no configuration at all are omitted. `configs` is injectable for tests;
 * production always reads the checked-in catalogue.
 */
export function readCricketServers(
  configs: readonly CricketServerConfig[] = CRICKET_SERVERS
): CricketServerConfig[] {
  const servers: CricketServerConfig[] = [];

  configs.forEach((config, index) => {
    const name = text(config.name);
    const url = text(config.url);
    const declaredTypes = mediaTypes(config.mediaTypes);

    // An untouched entry is not a broken one — leave it out of the panel.
    if (!name && !url && declaredTypes.length === 0) return;

    const servesCricket =
      declaredTypes.length === 0 || declaredTypes.includes("cricket");
    const enabled = config.enabled !== false;
    const priority = Number.isFinite(config.priority)
      ? config.priority
      : (index + 1) * 10;
    const note = servesCricket
      ? text(config.note)
      : text(config.note) ?? "mediaTypes does not list cricket";

    servers.push({
      id: config.id,
      name: name ?? `Cricket Server ${index + 1}`,
      url: url ?? "",
      priority,
      ...(enabled && servesCricket ? {} : { enabled: false }),
      ...(note ? { note } : {}),
    });
  });

  return servers;
}

function unavailableReason(server: CricketServerConfig): string | null {
  if (!server.url) return "No stream URL set";
  if (server.enabled === false) return server.note ?? "Disabled";
  if (!isSafeCricketSourceUrl(server.url)) {
    return "Stream URL must be an absolute https:// URL";
  }
  return null;
}

/**
 * Build a plan from an explicit server list. Exported for tests; the page uses
 * the environment-backed default below.
 */
export function buildCricketPlaybackPlan(
  servers: readonly CricketServerConfig[] = readCricketServers()
): PlaybackPlan {
  const providers: ProviderDescriptor[] = [];
  const candidates: PlaybackCandidate[] = [];

  for (const server of servers) {
    const reason = unavailableReason(server);
    const provider: ProviderDescriptor = {
      id: server.id,
      displayName: server.name,
      priority: server.priority,
      capabilities: CRICKET_CAPABILITIES,
      available: reason === null,
      ...(reason === null ? {} : { unavailableReason: reason }),
    };
    providers.push(provider);

    if (reason === null) {
      candidates.push({
        provider,
        surface: {
          kind: "embed",
          urlTemplate: cricketEmbedHref(server.url),
          sandbox: CRICKET_EMBED_SANDBOX,
        },
      });
    }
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

/** The plan rendered by /watch/cricket. */
export function getCricketPlaybackPlan(): PlaybackPlan {
  return buildCricketPlaybackPlan();
}

/**
 * Origins /api/cricket/embed may fetch: every safe configured server, plus the
 * known nested player origins. Anything else is rejected by the route.
 * `servers` is injectable for tests; production reads the catalogue.
 */
export function getCricketEmbedAllowlist(
  servers: readonly CricketServerConfig[] = readCricketServers()
): Set<string> {
  const origins = new Set<string>(CRICKET_NESTED_ORIGINS);

  for (const server of servers) {
    if (!isSafeCricketSourceUrl(server.url)) continue;
    try {
      origins.add(new URL(server.url).origin);
    } catch {
      // unavailableReason() already reports the malformed URL.
    }
  }

  return origins;
}
