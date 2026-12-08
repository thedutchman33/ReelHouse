// Revibe release resolution.
//
// The newest GitHub release is read straight from api.github.com **in the
// visitor's browser**, which is the workflow metrolist.cc uses. Two reasons
// that matters:
//
//   * GitHub's unauthenticated REST quota (60 requests per hour) is counted
//     per originating IP. A Cloudflare Worker egresses from a pool shared with
//     every other tenant, so that allowance is usually already spent and the
//     request fails at random — which is exactly what /api/revibe/releases hit.
//     From the browser the request spends the visitor's own allowance instead.
//   * Nothing is cached at our edge, so a GitHub failure can only affect the
//     tab it happened in. No response is ever stored and served to everyone.
//
// The resolver keeps three pieces of module state for the life of the page:
//   * `inflight` — one shared promise, so a prefetch and every dialog open
//     reuse the same request instead of firing duplicates;
//   * `freshUntil` — a 60 s window, matching the Cache-Control GitHub sends;
//   * `lastGood` — the last release that loaded. A later failure returns that
//     instead of throwing, so a working download never regresses to an error.

export const REVIBE_RELEASES_URL =
  "https://github.com/thedutchman33/revibe/releases";
export const REVIBE_LATEST_RELEASE_URL = `${REVIBE_RELEASES_URL}/latest`;

const LATEST_RELEASE_API =
  "https://api.github.com/repos/thedutchman33/revibe/releases/latest";

/** Give up on a request that has not answered within ten seconds. */
const TIMEOUT_MS = 10_000;
/** Reuse one successful response for a minute before asking GitHub again. */
const FRESH_MS = 60_000;

export interface ReleaseAsset {
  name: string;
  /** GitHub's browser_download_url — the public asset URL. */
  url: string;
  /** Size in bytes; 0 when GitHub did not report one. */
  size: number;
}

export interface RevibeRelease {
  /** Release name (or tag) shown in the dialog's status line. */
  label: string;
  tag: string | null;
  assets: ReleaseAsset[];
}

interface GithubAsset {
  name?: unknown;
  browser_download_url?: unknown;
  size?: unknown;
}

interface GithubRelease {
  name?: unknown;
  tag_name?: unknown;
  assets?: unknown;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** Normalise GitHub's payload down to the handful of fields the dialog uses. */
function toRelease(payload: GithubRelease): RevibeRelease {
  const raw = Array.isArray(payload.assets) ? payload.assets : [];
  const assets: ReleaseAsset[] = [];

  for (const entry of raw as GithubAsset[]) {
    if (!entry || typeof entry !== "object") continue;
    const name = asString(entry.name);
    const url = asString(entry.browser_download_url);
    if (!name || !url) continue;
    assets.push({
      name,
      url,
      size: typeof entry.size === "number" ? entry.size : 0,
    });
  }

  const tag = asString(payload.tag_name);
  return {
    label: asString(payload.name) ?? tag ?? "Latest release",
    tag,
    assets,
  };
}

let inflight: Promise<RevibeRelease> | undefined;
let lastGood: RevibeRelease | undefined;
let freshUntil = 0;

async function request(): Promise<RevibeRelease> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error("GitHub release request timed out"));
      controller.abort();
    }, TIMEOUT_MS);
  });

  try {
    const response = await Promise.race([
      fetch(LATEST_RELEASE_API, {
        signal: controller.signal,
        headers: { Accept: "application/vnd.github+json" },
        // This module tracks freshness itself; let the browser revalidate
        // rather than answering from its own copy of a response.
        cache: "no-cache",
      }),
      timeout,
    ]);

    if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
    return toRelease((await response.json()) as GithubRelease);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The latest release, shared by every caller on the page.
 *
 * A failed attempt clears the cache so the next call retries immediately — the
 * error state is never sticky for longer than the visitor keeps the dialog
 * open.
 */
export function loadLatestRelease(): Promise<RevibeRelease> {
  if (!inflight || Date.now() >= freshUntil) {
    freshUntil = Infinity; // a second caller joins the request already running
    inflight = request()
      .then((release) => {
        lastGood = release;
        freshUntil = Date.now() + FRESH_MS;
        return release;
      })
      .catch((error: unknown) => {
        inflight = undefined;
        if (lastGood) return lastGood;
        throw error;
      });
  }
  return inflight;
}

/**
 * The first asset whose file name matches one of the platform's patterns.
 *
 * Patterns are ordered: the first one that matches anywhere in the release
 * wins, so a platform can list several accepted names (installer and portable
 * build, per-architecture files) without special cases here.
 */
export function findAsset(
  assets: readonly ReleaseAsset[],
  patterns: readonly RegExp[],
): ReleaseAsset | null {
  for (const pattern of patterns) {
    const match = assets.find((asset) => pattern.test(asset.name));
    if (match) return match;
  }
  return null;
}

/** Human size for the status line, e.g. `23 MB`. Empty when unknown. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const rounded = unit === 0 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${units[unit]}`;
}
