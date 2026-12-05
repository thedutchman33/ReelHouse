import "server-only";

import type { TrailerFeed, TrailerKind } from "@/types";
import { fetchHtmlWithCookie } from "./moctale-transport";
import {
  extractMoctaleSpacesPayload,
  parseMoctaleSpacesFeed,
} from "./moctale-trailers";

const SPACES_URL = "https://www.moctale.in/spaces";
const CACHE_TTL_MS = 10 * 60 * 1000;
const FAILURE_TTL_MS = 2 * 60 * 1000;

const cache = new Map<
  string,
  { expiresAt: number; value: TrailerFeed | null }
>();
const inflight = new Map<string, Promise<TrailerFeed | null>>();

async function fetchSpacesHtml(page: number): Promise<string | null> {
  const cookie = process.env.MOCTALE_COOKIE?.trim();
  if (!cookie) return null;
  // The Worker build swaps the transport for a fetch-only implementation; in
  // Node this keeps the curl path that Moctale's edge requires.
  return fetchHtmlWithCookie(`${SPACES_URL}?page=${page}&space_type=VIDEOS`, cookie);
}

/**
 * The authenticated Moctale Spaces video feed, ordered by the post's
 * published_at. Returns null when the cookie is absent, the session expired,
 * or the payload cannot be parsed; /trailers then keeps its TMDB feed.
 */
export async function getMoctaleTrailerFeed(
  kind: TrailerKind,
  page = 1
): Promise<TrailerFeed | null> {
  if (!process.env.MOCTALE_COOKIE?.trim()) return null;

  const safePage = Math.max(1, Math.floor(page) || 1);
  const key = `${kind}:${safePage}`;
  const cached = cache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const pending = inflight.get(key);
  if (pending) return pending;

  const request = (async () => {
    const html = await fetchSpacesHtml(safePage);
    const payload = html ? extractMoctaleSpacesPayload(html) : null;
    const feed = payload
      ? parseMoctaleSpacesFeed(payload, kind, safePage)
      : null;

    cache.set(key, {
      expiresAt: Date.now() + (feed ? CACHE_TTL_MS : FAILURE_TTL_MS),
      value: feed,
    });
    return feed;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, request);
  return request;
}
