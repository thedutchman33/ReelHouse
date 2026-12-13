// ---------------------------------------------------------------------------
// OTT directory endpoints + live-channel playback plans.
//
// The OTT pages were Server Components that called four TMDB functions during
// rendering. The same calls move here; the page keeps its exact markup and the
// responses are shaped so no component prop changes.
// ---------------------------------------------------------------------------
import {
  getProviderName,
  getProviderTitles,
  getWatchProviders,
  providerRegion,
} from "@/lib/tmdb";
import {
  dedupeByFamily,
  familyFor,
  featuredProviders,
  sortProviders,
} from "@/lib/provider-logos";
import { getCricketPlaybackPlan } from "@/lib/cricket-playback";
import { getF1PlaybackPlan, getF1PreconnectOrigin } from "@/lib/f1-playback";
import { cachedJson, json } from "../lib/cache";
import { CACHE_POLICY } from "../lib/cache-policy";

/**
 * GET /api/ott — the wordmark-backed provider directory.
 *
 * The browse pages read this list before they can filter, so it is cached for
 * six hours with the rest of their data.
 */
export function ottIndex(request: Request, ctx: ExecutionContext): Promise<Response> {
  return cachedJson(request, ctx, CACHE_POLICY.catalogue, async () => {
    const all = await getWatchProviders("US");
    return json({ providers: featuredProviders(all) }, CACHE_POLICY.catalogue);
  });
}

/**
 * GET /api/ott/:id?page=&q=
 *
 * Mirrors the old page exactly, including its variant redirect: a reseller
 * catalog (e.g. "HBO Max Amazon Channel") resolves to the brand's flagship page
 * instead of presenting itself as the brand. The SPA performs the redirect; the
 * response carries the target so the decision stays server-side and testable.
 */
export async function ottCatalog(
  request: Request,
  ctx: ExecutionContext,
  params: { id: string }
): Promise<Response> {
  const providerId = Number(params.id);
  if (!Number.isFinite(providerId)) {
    return json({ error: "bad_provider" }, { status: 400 });
  }
  const url = new URL(request.url);
  const page = Math.max(1, Math.floor(Number(url.searchParams.get("page")) || 1));
  const q = (url.searchParams.get("q") ?? "").trim();

  return cachedJson(request, ctx, CACHE_POLICY.catalogue, async () => {
    const [provider, items, allProviders] = await Promise.all([
      getProviderName(providerId),
      getProviderTitles(providerId, page, "US", q || undefined),
      getWatchProviders("US"),
    ]);
    if (!provider) return json({ error: "not_found" }, { status: 404 });

    const family = familyFor(provider.name);
    if (family) {
      const members = allProviders.filter((p) => familyFor(p.name) === family);
      const flagship = sortProviders(dedupeByFamily(members))[0];
      if (flagship && flagship.id !== providerId) {
        return json({ redirectTo: `/ott/${flagship.id}` }, CACHE_POLICY.catalogue);
      }
    }

    return json(
      {
        provider,
        items,
        page,
        q,
        region: providerRegion(providerId),
        hasNext: items.length >= 20,
      },
      CACHE_POLICY.catalogue
    );
  });
}

/**
 * GET /api/live-plan?kind=f1|cricket
 *
 * The two live watch pages resolved their plan during rendering. Both plans are
 * pure configuration lookups, so they are cheap; caching them keeps the player
 * page instant.
 *
 * `CACHE_POLICY.livePlan` is five seconds (not the five-minute `live` window)
 * because this payload is the Servers picker: an edited server catalogue must
 * reach a visitor almost immediately. See cache-policy.ts.
 */
export function livePlan(request: Request, ctx: ExecutionContext): Promise<Response> {
  const kind = new URL(request.url).searchParams.get("kind");
  if (kind !== "f1" && kind !== "cricket") {
    return Promise.resolve(json({ error: "bad_kind" }, { status: 400 }));
  }
  return cachedJson(request, ctx, CACHE_POLICY.livePlan, async () => {
    if (kind === "f1") {
      return json(
        { plan: getF1PlaybackPlan(), preconnect: getF1PreconnectOrigin() },
        CACHE_POLICY.livePlan
      );
    }
    return json({ plan: getCricketPlaybackPlan(), preconnect: null }, CACHE_POLICY.livePlan);
  });
}
