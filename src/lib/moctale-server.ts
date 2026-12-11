import "server-only";

import type { Media } from "@/types";
import {
  HTML_ACCEPT,
  fetchPlainText,
  fetchPublicHtml,
} from "./moctale-transport";
import {
  moctaleContentUrl,
  moctaleTitleTokens,
  moctaleUrlForSlug,
  parseMoctalePage,
} from "./moctale";

/**
 * A title's Moctale page is a fixed record of community votes, and a cold
 * scrape costs 0.8–1.1 s. Keep a parsed snapshot for a year — the longest TTL
 * HTTP and the edge cache accept — so a title is scraped once rather than once
 * an hour. Exported so the snapshot route declares the same window.
 */
export const MOCTALE_SNAPSHOT_CACHE_S = 365 * 24 * 60 * 60;
const CACHE_TTL_MS = MOCTALE_SNAPSHOT_CACHE_S * 1000;
/** A failed scrape is retried soon: a block or challenge is not a verdict. */
const FAILURE_TTL_MS = 5 * 60 * 1000;
const SITEMAP_URL = "https://www.moctale.in/sitemap-content.xml";
const SITEMAP_TTL_MS = 12 * 60 * 60 * 1000;
/** Renamed titles are checked against at most this many sitemap candidates. */
const MAX_SLUG_CANDIDATES = 4;

type FetchedMedia = Pick<Media, "title" | "releaseDate" | "type"> & {
  cast?: Media["cast"];
};

type Snapshot = Awaited<ReturnType<typeof parseMoctalePage>>;

type CachedSnapshot = {
  expiresAt: number;
  value: Snapshot;
};

const snapshotCache = new Map<string, CachedSnapshot>();
const inflight = new Map<string, Promise<CachedSnapshot["value"]>>();

let slugCache: { expiresAt: number; slugs: string[] } | null = null;
let slugInflight: Promise<string[]> | null = null;

/** Every public title slug Moctale publishes (sitemap is public and cached). */
async function getContentSlugs(): Promise<string[]> {
  if (slugCache && slugCache.expiresAt > Date.now()) return slugCache.slugs;
  if (slugInflight) return slugInflight;

  slugInflight = (async () => {
    const xml =
      (await fetchPlainText(SITEMAP_URL, "application/xml,text/xml,*/*")) ?? "";
    const slugs = Array.from(
      xml.matchAll(/<loc>https?:\/\/[^<]*\/content\/([^<]+)<\/loc>/g)
    ).map((match) => match[1].trim());
    slugCache = { expiresAt: Date.now() + SITEMAP_TTL_MS, slugs };
    return slugs;
  })().finally(() => {
    slugInflight = null;
  });

  return slugInflight;
}

function slugYear(slug: string): number | undefined {
  const match = slug.match(/-(\d{4})$/);
  return match ? Number(match[1]) : undefined;
}

/**
 * Sitemap slugs worth checking for a title Moctale filed under another name
 * (TMDB's "Ramayana: Rise of a Legend" is Moctale's "Ramayana: Part One").
 * Only same-era slugs sharing a meaningful title word qualify; the caller
 * still verifies each page by cast before accepting it.
 */
function candidateSlugs(slugs: string[], media: FetchedMedia): string[] {
  const releaseYear = Number(media.releaseDate?.match(/^\d{4}/)?.[0]);
  if (!Number.isFinite(releaseYear)) return [];
  const years = new Set([releaseYear - 1, releaseYear, releaseYear + 1]);
  const titleTokens = moctaleTitleTokens(media.title);
  if (titleTokens.length === 0) return [];

  const scored: { slug: string; score: number }[] = [];
  for (const slug of slugs) {
    const year = slugYear(slug);
    if (year === undefined || !years.has(year)) continue;
    const slugTokens = new Set(slug.split("-"));
    const shared = titleTokens.filter((token) => slugTokens.has(token)).length;
    // At least a third of the title's words must appear in the slug.
    if (shared === 0 || shared * 3 < titleTokens.length) continue;
    scored.push({
      slug,
      score: shared / titleTokens.length + shared / Math.max(1, slugTokens.size),
    });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.slug.localeCompare(b.slug))
    .slice(0, MAX_SLUG_CANDIDATES)
    .map((entry) => entry.slug);
}

async function fetchSnapshot(
  url: string,
  media: FetchedMedia,
  castNames: readonly string[]
): Promise<Snapshot> {
  const html = await fetchPublicHtml(url, HTML_ACCEPT);
  if (!html) return null;
  return parseMoctalePage(html, media, url, { castNames });
}

async function loadSnapshot(
  key: string,
  media: FetchedMedia
): Promise<Snapshot> {
  const castNames = media.cast?.map((member) => member.name) ?? [];

  // The common case: Moctale's slug is the title-year path we would build.
  let snapshot = await fetchSnapshot(
    moctaleContentUrl(media),
    media,
    castNames
  );

  // Renamed titles only: shortlist sitemap slugs, then let the cast on each
  // page prove it is the same production. Without cast data there is nothing
  // safe to match on, so the Moctale block stays hidden.
  if (!snapshot && castNames.length >= 2) {
    const slugs = await getContentSlugs();
    for (const slug of candidateSlugs(slugs, media)) {
      snapshot = await fetchSnapshot(
        moctaleUrlForSlug(slug),
        media,
        castNames
      );
      if (snapshot) break;
    }
  }

  const cacheEntry: CachedSnapshot = {
    expiresAt: Date.now() + (snapshot ? CACHE_TTL_MS : FAILURE_TTL_MS),
    value: snapshot,
  };
  snapshotCache.set(key, cacheEntry);
  return snapshot;
}

/**
 * Server-only Moctale snapshot loader. It never fabricates a snapshot: any
 * failure results in null, and callers render no Moctale cards.
 */
export async function getMoctaleSnapshot(
  media: FetchedMedia
): Promise<Snapshot> {
  if (!media.title) return null;

  const key = moctaleContentUrl(media);
  const cached = snapshotCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const pending = inflight.get(key);
  if (pending) return pending;

  const request = loadSnapshot(key, media).finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, request);
  return request;
}
