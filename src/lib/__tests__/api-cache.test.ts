import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cacheKeyFor,
  cachedResponse,
  json,
  peekCached,
  privateJson,
} from "../../../worker/lib/cache";
import {
  CACHE_POLICY,
  STALE_IF_ERROR,
  wireCacheControl,
} from "../../../worker/lib/cache-policy";

/**
 * In-memory stand-in for the Workers Cache API. Only the two methods this
 * module uses are implemented; the cast at the call site supplies the rest.
 */
class FakeCache {
  private readonly entries = new Map<string, Response>();

  async match(request: Request): Promise<Response | undefined> {
    return this.entries.get(request.url)?.clone();
  }

  async put(request: Request, response: Response): Promise<void> {
    this.entries.set(request.url, response.clone());
  }
}

interface Harness {
  ctx: ExecutionContext;
  settle: () => Promise<void>;
}

/** Collects `waitUntil` work so a test can wait for background writes. */
function harness(): Harness {
  const pending: Promise<unknown>[] = [];
  return {
    ctx: {
      waitUntil: (promise: Promise<unknown>) => {
        pending.push(promise);
      },
      passThroughOnException: () => {},
    } as ExecutionContext,
    settle: async () => {
      await Promise.allSettled(pending);
      pending.length = 0;
    },
  };
}

const request = (path = "/api/home", headers?: HeadersInit) =>
  new Request(`https://reelhouse.me${path}`, { headers });

let cache: FakeCache;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-11T12:00:00Z"));
  cache = new FakeCache();
  vi.stubGlobal("caches", { default: cache });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("edge cache", () => {
  it("serves a fresh entry without running the loader again", async () => {
    const { ctx, settle } = harness();
    let calls = 0;
    const load = async () => {
      calls += 1;
      return json({ ok: true }, { ttl: 21600, stale: 86400 });
    };

    const first = await cachedResponse(request(), ctx, load);
    expect(await first.text()).toBe('{"ok":true}');
    expect(first.headers.get("cache-control")).toBe(
      wireCacheControl({ ttl: 21600, stale: 86400 })
    );
    await settle();

    const second = await cachedResponse(request(), ctx, load);
    expect(calls).toBe(1);
    expect(second.headers.get("x-rh-cache")).toBe("HIT");
    expect(second.headers.get("age")).toBe("0");
    // Internal bookkeeping never reaches the wire.
    expect(second.headers.get("x-rh-ttl")).toBeNull();
    expect(second.headers.get("x-rh-stale")).toBeNull();
    expect(second.headers.get("x-rh-cached-at")).toBeNull();
    // A miss and a hit advertise the same policy; only Age/X-RH-Cache differ.
    expect(second.headers.get("cache-control")).toBe(
      first.headers.get("cache-control")
    );
  });

  it("keeps the stored copy for the whole fresh + stale + error window", async () => {
    const { ctx, settle } = harness();
    await cachedResponse(request(), ctx, async () =>
      json({ ok: true }, { ttl: 21600, stale: 86400 })
    );
    await settle();

    const stored = await cache.match(cacheKeyFor(request()));
    const retention = 21600 + 86400 + STALE_IF_ERROR;
    expect(stored?.headers.get("cache-control")).toBe(
      `public, max-age=${retention}, s-maxage=${retention}`
    );
  });

  it("never stores a user-specific response", async () => {
    const { ctx, settle } = harness();
    let calls = 0;
    const load = async () => {
      calls += 1;
      return privateJson({ watchlist: ["603"] });
    };

    const first = await cachedResponse(request("/api/watchlist"), ctx, load);
    expect(first.headers.get("cache-control")).toContain("no-store");
    await settle();

    expect(await peekCached(request("/api/watchlist"))).toBeNull();
    await cachedResponse(request("/api/watchlist"), ctx, load);
    expect(calls).toBe(2);
  });

  it("strips Set-Cookie from the shared copy", async () => {
    const { ctx, settle } = harness();
    const load = async () =>
      json({ ok: true }, { ttl: 60, headers: { "Set-Cookie": "session=secret; Path=/" } });

    await cachedResponse(request("/api/public"), ctx, load);
    await settle();

    expect(await cache.match(cacheKeyFor(request("/api/public")))).toBeTruthy();
    const stored = await cache.match(cacheKeyFor(request("/api/public")));
    expect(stored?.headers.get("set-cookie")).toBeNull();

    const second = await cachedResponse(request("/api/public"), ctx, load);
    expect(second.headers.get("set-cookie")).toBeNull();
  });

  it("never stores a 404", async () => {
    const { ctx, settle } = harness();
    let calls = 0;
    const load = async () => {
      calls += 1;
      return json({ error: "not_found" }, { status: 404, ttl: 21600 });
    };

    await cachedResponse(request("/api/media/tv/999999999"), ctx, load);
    await settle();
    await cachedResponse(request("/api/media/tv/999999999"), ctx, load);
    expect(calls).toBe(2);
  });

  it("serves the last good body when the upstream throws", async () => {
    const { ctx, settle } = harness();
    const media = request("/api/media/movie/603");
    await cachedResponse(media, ctx, async () =>
      json({ title: "The Matrix" }, { ttl: 60 })
    );
    await settle();

    vi.setSystemTime(Date.now() + 61_000);
    const stale = await cachedResponse(media, ctx, async () => {
      throw new Error("upstream down");
    });

    expect(stale.headers.get("x-rh-cache")).toBe("STALE");
    expect(stale.headers.get("warning")).toContain("110");
    expect(await stale.text()).toBe('{"title":"The Matrix"}');
  });

  it("does not replace a good entry with an upstream 5xx", async () => {
    const { ctx, settle } = harness();
    await cachedResponse(request(), ctx, async () =>
      json({ ok: 1 }, { ttl: 60 })
    );
    await settle();

    vi.setSystemTime(Date.now() + 61_000);
    const stale = await cachedResponse(request(), ctx, async () =>
      json({ error: "upstream" }, { status: 502 })
    );

    expect(stale.headers.get("x-rh-cache")).toBe("STALE");
    expect(await stale.text()).toBe('{"ok":1}');
  });

  it("starts at most one background refresh per cooldown window", async () => {
    const { ctx, settle } = harness();
    let calls = 0;
    const load = async () => {
      calls += 1;
      return json({ n: calls }, { ttl: 60, stale: 3600 });
    };
    const row = request("/api/home/rows/trending");

    await cachedResponse(row, ctx, load);
    await settle();
    vi.setSystemTime(Date.now() + 120_000);

    const first = await cachedResponse(row, ctx, load);
    const second = await cachedResponse(row, ctx, load);
    expect(first.headers.get("x-rh-cache")).toBe("HIT");
    expect(second.headers.get("x-rh-cache")).toBe("HIT");

    await settle();
    expect(calls).toBe(2);
  });

  it("peeks a fresh entry but not an expired one", async () => {
    const { ctx, settle } = harness();
    await cachedResponse(request(), ctx, async () => json({ ok: 1 }, { ttl: 60 }));
    await settle();

    expect(await peekCached(request())).not.toBeNull();
    vi.setSystemTime(Date.now() + 61_000);
    expect(await peekCached(request())).toBeNull();
  });

  it("normalises query order and tracking parameters, and ignores identity", () => {
    const first = new Request(
      "https://reelhouse.me/api/browse?type=movie&page=2&utm_source=newsletter",
      { headers: { cookie: "session=alice", authorization: "Bearer alice" } }
    );
    const second = new Request(
      "https://www.reelhouse.me/api/browse?page=2&type=movie&fbclid=abc",
      { headers: { cookie: "session=bob" } }
    );
    expect(cacheKeyFor(first).url).toBe(cacheKeyFor(second).url);
    expect(cacheKeyFor(request("/api/browse?type=movie&page=3")).url).not.toBe(
      cacheKeyFor(request("/api/browse?type=movie&page=2")).url
    );
  });

  it("maps a zero-second policy to no-store", () => {
    expect(wireCacheControl({ ttl: 0 })).toBe("no-store");
  });
});

describe("live-plan cache policy", () => {
  it("expires the server list within five seconds on every layer", () => {
    expect(CACHE_POLICY.livePlan).toEqual({ ttl: 5, stale: 0 });

    const wire = wireCacheControl(CACHE_POLICY.livePlan);
    expect(wire).toContain("max-age=5");
    expect(wire).toContain("s-maxage=5");
    // No stale window: a five-second-old plan is reloaded instead of served
    // while a refresh runs behind it.
    expect(wire).toContain("stale-while-revalidate=0");
  });

  it("reloads a stored plan instead of serving it after five seconds", async () => {
    const { ctx, settle } = harness();
    let calls = 0;
    const plan = request("/api/live-plan?kind=cricket");
    const load = async () => {
      calls += 1;
      return json({ plan: { call: calls } }, CACHE_POLICY.livePlan);
    };

    await cachedResponse(plan, ctx, load, CACHE_POLICY.livePlan);
    await settle();
    const hit = await cachedResponse(plan, ctx, load, CACHE_POLICY.livePlan);
    expect(hit.headers.get("x-rh-cache")).toBe("HIT");

    vi.setSystemTime(Date.now() + 6_000);
    const miss = await cachedResponse(plan, ctx, load, CACHE_POLICY.livePlan);
    expect(calls).toBe(2);
    expect(miss.headers.get("x-rh-cache")).toBe("MISS");
  });
});
