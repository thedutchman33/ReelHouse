import "server-only";

import { execFile } from "node:child_process";
import { promisify } from "node:util";

// ---------------------------------------------------------------------------
// Moctale HTTP transport — Node implementation.
//
// Kept byte-for-byte equivalent to the inline helpers it replaced: an ordinary
// `fetch` first, then a curl fallback, because Moctale's Cloudflare edge rejects
// some Node TLS fingerprints even for public pages.
//
// The Cloudflare Worker build aliases this module to
// worker/lib/moctale-transport.ts, where outbound requests leave through
// Cloudflare's own network stack and the fingerprint problem does not exist.
// ---------------------------------------------------------------------------
const execFileAsync = promisify(execFile);

export const MOCTALE_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
export const HTML_ACCEPT =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8";

/** A Moctale page that actually rendered, rather than a challenge or 404. */
export function looksLikeMoctalePage(html: string): boolean {
  return (
    html.includes("initialContent") &&
    html.includes("genre_list") &&
    !/Just a moment\.\.\./i.test(html.slice(0, 1200))
  );
}

async function fetchTextWithNode(url: string, accept: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      next: { revalidate: 3600 },
      headers: {
        accept,
        "accept-language": "en-US,en;q=0.9",
        "cache-control": "no-cache",
        "user-agent": MOCTALE_USER_AGENT,
      },
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  }
}

async function curlText(args: string[], timeout: number): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("curl", args, {
      encoding: "utf8",
      maxBuffer: 24 * 1024 * 1024,
      timeout,
      windowsHide: true,
    });
    return stdout;
  } catch {
    return null;
  }
}

export async function fetchPlainText(url: string, accept: string): Promise<string | null> {
  return (
    (await fetchTextWithNode(url, accept)) ??
    (await curlText(["--silent", "--show-error", "--location", "--compressed", "--max-time", "7", "--user-agent", MOCTALE_USER_AGENT, url], 9000))
  );
}

export async function fetchPublicHtml(url: string, accept: string): Promise<string | null> {
  const nodeHtml = await fetchTextWithNode(url, accept);
  if (nodeHtml && looksLikeMoctalePage(nodeHtml)) return nodeHtml;
  // Deliberately leaves Accept at curl's default `*/*`: Chrome's HTML Accept
  // header makes Cloudflare serve its managed challenge for these requests.
  const curlHtml = await curlText(
    ["--silent", "--show-error", "--location", "--compressed", "--max-time", "7", "--user-agent", MOCTALE_USER_AGENT, url],
    9000
  );
  return curlHtml && looksLikeMoctalePage(curlHtml) ? curlHtml : null;
}

export async function fetchHtmlWithCookie(
  url: string,
  cookie: string
): Promise<string | null> {
  return curlText(
    [
      "--silent",
      "--show-error",
      "--location",
      "--compressed",
      "--max-time",
      "12",
      "--user-agent",
      MOCTALE_USER_AGENT,
      "--cookie",
      cookie,
      url,
    ],
    15000
  );
}

export async function fetchJsonWithCookie(
  url: string,
  cookie: string,
  referer: string
): Promise<unknown | null> {
  const stdout = await curlText(
    [
      "--silent",
      "--show-error",
      "--location",
      "--compressed",
      "--max-time",
      "10",
      "--user-agent",
      MOCTALE_USER_AGENT,
      "--cookie",
      cookie,
      "--header",
      "Accept: application/json",
      "--header",
      `Referer: ${referer}`,
      url,
    ],
    12000
  );
  if (!stdout) return null;
  const body = stdout.trim();
  if (!body.startsWith("{") && !body.startsWith("[")) return null;
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
}
