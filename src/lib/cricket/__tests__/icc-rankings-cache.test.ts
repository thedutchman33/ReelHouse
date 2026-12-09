import { describe, expect, it, vi } from "vitest";
import {
  createIccRankingsCache,
  ICC_CACHE_TTL_MS,
} from "@/lib/cricket/providers/icc-rankings";
import type { Gender, MatchFormat, RankingSet } from "@/lib/cricket/types";

const TTL = ICC_CACHE_TTL_MS;

function rankingSet(gender: Gender, format: MatchFormat = "Test"): RankingSet {
  return {
    gender,
    format,
    asOf: "2026-12-01",
    team: [
      { position: 1, name: "South Africa", code: "SA", rating: 125, points: 3262, change: null },
    ],
    batting: [],
    bowling: [],
    allRounder: [],
  };
}

/** A cache with a controllable clock and loader. */
function setup(load: () => Promise<RankingSet[]>) {
  let clock = 1_700_000_000_000;
  const now = () => clock;
  const cache = createIccRankingsCache({ load, now });
  return {
    cache,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

describe("ICC rankings cache", () => {
  it("misses once, then serves the cached tables without touching the network", async () => {
    const load = vi.fn(async () => [rankingSet("men"), rankingSet("men", "ODI")]);
    const { cache } = setup(load);

    expect(await cache.get("men")).toHaveLength(2);
    expect(load).toHaveBeenCalledTimes(1);

    expect(await cache.get("men")).toHaveLength(2);
    expect(await cache.get("men")).toHaveLength(2);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("refreshes after six hours", async () => {
    const load = vi.fn(async () => [rankingSet("men")]);
    const { cache, advance } = setup(load);

    await cache.get("men");
    advance(TTL - 1);
    await cache.get("men");
    expect(load).toHaveBeenCalledTimes(1);

    advance(2);
    await cache.get("men");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("serves stale tables when the refresh fails after expiry", async () => {
    const load = vi.fn(async (): Promise<RankingSet[]> => [rankingSet("men")]);
    const { cache, advance } = setup(load);

    await cache.get("men");
    advance(TTL + 1);
    load.mockRejectedValueOnce(new Error("ICC rankings responded 403"));

    await expect(cache.get("men")).resolves.toHaveLength(1);
    expect(cache.peek("men")).toHaveLength(1);

    // A second failure keeps serving what is left rather than blanking the page.
    advance(61_000);
    load.mockRejectedValueOnce(new Error("network"));
    await expect(cache.get("men")).resolves.toHaveLength(1);
  });

  it("shares one in-flight load between concurrent callers", async () => {
    let release!: (sets: RankingSet[]) => void;
    const load = vi.fn(
      () =>
        new Promise<RankingSet[]>((resolve) => {
          release = resolve;
        })
    );
    const { cache } = setup(load);

    const men = cache.get("men");
    const women = cache.get("women");
    const all = cache.all();
    expect(load).toHaveBeenCalledTimes(1);

    release([rankingSet("men"), rankingSet("women", "ODI")]);
    expect(await men).toHaveLength(1);
    expect(await women).toHaveLength(1);
    expect(await all).toHaveLength(2);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("shares one failing load between concurrent callers", async () => {
    let reject!: (error: Error) => void;
    const load = vi.fn(
      () =>
        new Promise<RankingSet[]>((_, deny) => {
          reject = deny;
        })
    );
    const { cache } = setup(load);

    const first = cache.get("men");
    const second = cache.get("women");
    expect(load).toHaveBeenCalledTimes(1);

    reject(new Error("timeout"));
    await expect(first).resolves.toEqual([]);
    await expect(second).resolves.toEqual([]);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("backs off for a minute after a failure instead of retrying every request", async () => {
    const load = vi.fn(async (): Promise<RankingSet[]> => {
      throw new Error("500");
    });
    const { cache, advance } = setup(load);

    await expect(cache.get("men")).resolves.toEqual([]);
    expect(load).toHaveBeenCalledTimes(1);

    await cache.get("men");
    await cache.get("men");
    expect(load).toHaveBeenCalledTimes(1);

    advance(60_001);
    await cache.get("men");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("caches men and women independently and never caches an empty gender", async () => {
    const load = vi.fn(async (): Promise<RankingSet[]> => [rankingSet("men")]);
    const { cache, advance } = setup(load);

    // Men parses, women has no table in this snapshot.
    expect(await cache.get("men")).toHaveLength(1);
    expect(await cache.get("women")).toEqual([]);
    expect(cache.peek("women")).toHaveLength(0);
    expect(load).toHaveBeenCalledTimes(1);

    // Women's empty result is not cached as data, but it also does not trigger
    // another 1.5 MB read while the last attempt is inside the window.
    await cache.get("women");
    expect(load).toHaveBeenCalledTimes(1);

    // After expiry a new snapshot can bring the women's table in.
    advance(TTL + 1);
    load.mockResolvedValueOnce([rankingSet("men"), rankingSet("women", "ODI")]);
    expect(await cache.get("women")).toHaveLength(1);
    expect(cache.peek("women")).toHaveLength(1);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("does not cache an empty parse, but does not re-read it on every request", async () => {
    const load = vi.fn(async (): Promise<RankingSet[]> => []);
    const { cache, advance } = setup(load);

    expect(await cache.get("men")).toEqual([]);
    expect(cache.peek("men")).toHaveLength(0);
    expect(load).toHaveBeenCalledTimes(1);

    await cache.get("men");
    expect(load).toHaveBeenCalledTimes(1);

    advance(TTL + 1);
    await cache.get("men");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("returns both genders from all() and keeps them when a refresh fails", async () => {
    const load = vi.fn(async (): Promise<RankingSet[]> => [
      rankingSet("men"),
      rankingSet("men", "ODI"),
      rankingSet("women", "T20I"),
    ]);
    const { cache, advance } = setup(load);

    expect(await cache.all()).toHaveLength(3);
    expect(load).toHaveBeenCalledTimes(1);

    advance(TTL + 1);
    load.mockRejectedValueOnce(new Error("403"));
    expect(await cache.all()).toHaveLength(3);
    expect(cache.peek("men")).toHaveLength(2);
    expect(cache.peek("women")).toHaveLength(1);
  });
});
