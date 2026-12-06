// ---------------------------------------------------------------------------
// Moctale HTTP transport — Cloudflare Workers implementation.
//
// Why this exists: the Node app fell back to `curl` because Moctale's Cloudflare
// edge rejected Node's TLS fingerprint on some requests. A Worker's outbound
// fetch does not use Node's TLS stack — it leaves through Cloudflare's own
// network — so the fingerprint that caused the rejection is not present. Plain
// `fetch` is therefore the supported, correct transport here, and no subprocess
// (which Workers cannot spawn) is needed.
//
// Every function returns null rather than throwing, exactly like the Node
// version, so callers keep their existing "no data" behaviour.
// ---------------------------------------------------------------------------
export const MOCTALE_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
export const HTML_ACCEPT =
  "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8";

export function looksLikeMoctalePage(html: string): boolean {
  return (
    html.includes("initialContent") &&
    html.includes("genre_list") &&
    !/Just a moment\.\.\./i.test(html.slice(0, 1200))
  );
}

async function get(url: string, init: RequestInit, timeoutMs: number): Promise<Response | null> {
  try {
    return await fetch(url, {
      ...init,
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return null;
  }
}

function textHeaders(accept: string): HeadersInit {
  return {
    accept,
    "accept-language": "en-US,en;q=0.9",
    "cache-control": "no-cache",
    "user-agent": MOCTALE_USER_AGENT,
  };
}

export async function fetchPlainText(url: string, accept: string): Promise<string | null> {
  const response = await get(url, { headers: textHeaders(accept) }, 7000);
  if (!response?.ok) return null;
  try {
    return await response.text();
  } catch {
    return null;
  }
}

export async function fetchPublicHtml(url: string, accept: string): Promise<string | null> {
  const response = await get(url, { headers: textHeaders(accept) }, 6500);
  if (!response?.ok) return null;
  const html = await response.text().catch(() => "");
  return html && looksLikeMoctalePage(html) ? html : null;
}

export async function fetchHtmlWithCookie(
  url: string,
  cookie: string
): Promise<string | null> {
  const response = await get(
    url,
    {
      headers: {
        ...textHeaders(HTML_ACCEPT),
        cookie,
      },
    },
    12000
  );
  if (!response?.ok) return null;
  try {
    return await response.text();
  } catch {
    return null;
  }
}

export async function fetchJsonWithCookie(
  url: string,
  cookie: string,
  referer: string
): Promise<unknown | null> {
  const response = await get(
    url,
    {
      headers: {
        accept: "application/json",
        "accept-language": "en-US,en;q=0.9",
        "user-agent": MOCTALE_USER_AGENT,
        cookie,
        referer,
      },
    },
    10000
  );
  if (!response?.ok) {
    console.warn("[moctale] member API rejected", {
      url,
      status: response?.status ?? null,
      mitigated: response?.headers.get("cf-mitigated"),
      contentType: response?.headers.get("content-type"),
    });
    return null;
  }
  try {
    const body = (await response.text()).trim();
    if (!body.startsWith("{") && !body.startsWith("[")) {
      console.warn("[moctale] member API returned non-JSON", {
        url,
        status: response.status,
        contentType: response.headers.get("content-type"),
      });
      return null;
    }
    return JSON.parse(body) as unknown;
  } catch {
    return null;
  }
}
