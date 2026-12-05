import { describe, expect, it } from "vitest";
import type { VideoProviderConfig } from "@/config/video-providers";
import {
  canAutoFallback,
  compareProviders,
  expandTemplate,
  findCandidate,
  orderProviders,
  playableCandidates,
  selectFallbackCandidate,
  selectInitialCandidate,
  switchableCandidates,
} from "@/lib/playback/manager";
import {
  describePlaybackSlots,
  isSafePlayerUrlTemplate,
  isSlotConfigured,
  readProviderSlots,
  slotUnavailableReason,
  templateFor,
} from "@/lib/playback/registry";
import {
  BUILT_IN_PLAYER_ID,
  buildBuiltInCandidate,
} from "@/lib/playback/builtin";
import { getPlaybackPlan } from "@/lib/providers";
import type {
  PlaybackCandidate,
  ProviderCapabilities,
  ProviderDescriptor,
} from "@/lib/playback/types";
import type { PlaybackServer } from "@/types";

// ---------------------------------------------------------------------------
// Provider architecture tests. Every rule (catalogue normalization, priority,
// enable/disable, manual switching, fallback, movie/TV configuration) is
// verified against the checked-in catalogue, synthetic fixture entries, the
// built-in surface, and in-test provider fixtures.
//
// `server-only` is aliased to a stub by vitest.config.mts, so the server-side
// registry and provider modules are importable here.
// ---------------------------------------------------------------------------

const CAPS = (over: Partial<ProviderCapabilities> = {}): ProviderCapabilities => ({
  canReportProgress: false,
  canReportFailure: false,
  supportedMediaTypes: ["movie", "tv"],
  ...over,
});

function provider(
  id: string,
  priority: number,
  over: Partial<ProviderDescriptor> = {}
): ProviderDescriptor {
  return {
    id,
    displayName: id,
    priority,
    surface: "embed",
    capabilities: CAPS(),
    available: true,
    isBuiltIn: false,
    ...over,
  };
}

function candidate(p: ProviderDescriptor): PlaybackCandidate {
  return { provider: p, surface: { kind: "embed", urlTemplate: `/p/${p.id}/{id}` } };
}

// ------------------------------ ordering ------------------------------------

describe("provider ordering", () => {
  it("orders by priority, then by id so the order is stable", () => {
    const list = [provider("c", 20), provider("b", 10), provider("a", 10)];
    expect(orderProviders(list).map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(compareProviders(provider("x", 1), provider("y", 2))).toBeLessThan(0);
    expect(compareProviders(provider("x", 2), provider("y", 2))).toBeLessThan(0);
  });

  it("does not mutate the input list", () => {
    const list = [provider("z", 99), provider("a", 1)];
    orderProviders(list);
    expect(list.map((p) => p.id)).toEqual(["z", "a"]);
  });
});

// -------------------- enable / disable + media types ------------------------

describe("playable candidates", () => {
  const cands = [
    candidate(provider("enabled", 10)),
    candidate(provider("disabled", 5, { available: false, unavailableReason: "Disabled" })),
    candidate(
      provider("movies-only", 1, { capabilities: CAPS({ supportedMediaTypes: ["movie"] }) })
    ),
  ];

  it("excludes unavailable providers even at the best priority", () => {
    expect(playableCandidates(cands, "movie").map((c) => c.provider.id)).toEqual([
      "movies-only",
      "enabled",
    ]);
  });

  it("excludes providers not configured for the requested media type", () => {
    expect(playableCandidates(cands, "tv").map((c) => c.provider.id)).toEqual(["enabled"]);
  });

  it("selects the highest-priority playable candidate by default", () => {
    expect(selectInitialCandidate(cands, "movie")?.provider.id).toBe("movies-only");
    expect(selectInitialCandidate(cands, "tv")?.provider.id).toBe("enabled");
  });

  it("honors a preferred provider, and ignores an unplayable preference", () => {
    expect(selectInitialCandidate(cands, "movie", "enabled")?.provider.id).toBe("enabled");
    expect(selectInitialCandidate(cands, "movie", "disabled")?.provider.id).toBe("movies-only");
    expect(selectInitialCandidate(cands, "tv", "movies-only")?.provider.id).toBe("enabled");
  });

  it("returns null when nothing can play the media type", () => {
    const movieOnly = [
      candidate(
        provider("m", 1, { capabilities: CAPS({ supportedMediaTypes: ["movie"] }) })
      ),
    ];
    expect(selectInitialCandidate(movieOnly, "tv")).toBeNull();
  });
});

describe("manual switching", () => {
  const cands = [
    candidate(provider("a", 10)),
    candidate(provider("b", 20)),
    candidate(provider("off", 1, { available: false, unavailableReason: "Disabled" })),
  ];

  it("finds any playable provider by id, regardless of priority", () => {
    expect(findCandidate(cands, "movie", "b")?.provider.id).toBe("b");
  });

  it("refuses to select a disabled or unknown provider", () => {
    expect(findCandidate(cands, "movie", "off")).toBeNull();
    expect(findCandidate(cands, "movie", "nope")).toBeNull();
  });
});

// ------------------------------- fallback -----------------------------------

describe("automatic fallback", () => {
  const signalling = provider("signalling", 10, {
    capabilities: CAPS({ canReportFailure: true }),
  });
  const silent = provider("silent", 20);
  const backup = provider("backup", 30, {
    capabilities: CAPS({ canReportFailure: true }),
  });
  const cands = [candidate(signalling), candidate(silent), candidate(backup)];

  it("is permitted only for a provider that reports its own failures", () => {
    expect(canAutoFallback(signalling)).toBe(true);
    expect(canAutoFallback(silent)).toBe(false);
  });

  it("moves to the next playable provider when failure was reported", () => {
    expect(
      selectFallbackCandidate(cands, "movie", "signalling")?.provider.id
    ).toBe("silent");
  });

  it("never switches away from a provider whose failures cannot be detected", () => {
    // A loaded-but-blank embed is indistinguishable from a working one, so this
    // has to stay a manual choice.
    expect(selectFallbackCandidate(cands, "movie", "silent")).toBeNull();
  });

  it("skips providers already attempted, and stops instead of looping", () => {
    expect(
      selectFallbackCandidate(cands, "movie", "signalling", ["silent"])?.provider.id
    ).toBe("backup");
    expect(
      selectFallbackCandidate(cands, "movie", "signalling", ["silent", "backup"])
    ).toBeNull();
  });

  it("returns null for an unknown or unplayable failed provider", () => {
    expect(selectFallbackCandidate(cands, "movie", "ghost")).toBeNull();
  });

  it("only considers providers that serve the media type", () => {
    const tvless = [
      candidate(signalling),
      candidate(
        provider("movies-only", 20, {
          capabilities: CAPS({ supportedMediaTypes: ["movie"] }),
        })
      ),
      candidate(backup),
    ];
    expect(selectFallbackCandidate(tvless, "tv", "signalling")?.provider.id).toBe(
      "backup"
    );
  });
});

// --------------------------- template expansion -----------------------------

describe("expandTemplate", () => {
  it("substitutes the media id, season and episode", () => {
    expect(
      expandTemplate("https://example.test/tv/{id}/{season}/{episode}", {
        id: 1399,
        season: 2,
        episode: 5,
      })
    ).toBe("https://example.test/tv/1399/2/5");
  });

  it("collapses tokens with no supplied value instead of leaking the token", () => {
    expect(expandTemplate("/p?id={id}&s={season}", { id: 7 })).toBe("/p?id=7&s=");
  });

  it("URI-encodes substituted values", () => {
    expect(expandTemplate("/p/{id}", { id: "a b/c" })).toBe("/p/a%20b%2Fc");
  });

  it("leaves unrecognized placeholders untouched", () => {
    expect(expandTemplate("/p/{id}/{unknown}", { id: 1 })).toBe("/p/1/{unknown}");
  });

});

// ---------------------------- provider catalogue ----------------------------

/** One synthetic catalogue entry; tests override only the field under test. */
function entry(over: Partial<VideoProviderConfig> = {}): VideoProviderConfig {
  return {
    slot: 1,
    name: "Example Provider",
    priority: 10,
    movieUrl: "https://example.test/m/{id}",
    ...over,
  };
}

describe("video provider catalogue", () => {
  it("ships all fourteen providers, enabled and playable", () => {
    const slots = readProviderSlots();
    expect(slots).toHaveLength(14);
    expect(slots.map((s) => s.id)).toEqual([
      "provider-1",
      "provider-2",
      "provider-3",
      "provider-4",
      "provider-5",
      "provider-6",
      "provider-7",
      "provider-8",
      "provider-9",
      "provider-10",
      "provider-11",
      "provider-12",
      "provider-13",
      "provider-14",
    ]);
    expect(slots.map((s) => s.displayName)).toEqual([
      "Videasy",
      "Filmu",
      "VidRock",
      "VidLink",
      "VidBolt",
      "VsEmbed",
      "VidRift",
      "VidReal",
      "VidFast",
      "Vidcore",
      "VidNest",
      "Cineverse",
      "GD Mirror",
      "VidOut",
    ]);
    for (const slot of slots) {
      expect(slot.enabled).toBe(true);
      expect(isSlotConfigured(slot)).toBe(true);
      expect(slot.configError).toBeUndefined();
    }
    expect(describePlaybackSlots()).toEqual({ configuredSlots: 14, enabledSlots: 14 });
  });

  it("does not read the legacy numbered environment variables", () => {
    process.env.VIDEO_PROVIDER_1_NAME = "From env";
    process.env.VIDEO_PROVIDER_15_MOVIE_URL = "https://env.test/m/{id}";
    try {
      const slots = readProviderSlots();
      expect(slots).toHaveLength(14);
      expect(slots[0].displayName).toBe("Videasy");
      expect(slots.some((s) => s.id === "provider-15")).toBe(false);
    } finally {
      delete process.env.VIDEO_PROVIDER_1_NAME;
      delete process.env.VIDEO_PROVIDER_15_MOVIE_URL;
    }
  });

  it("derives media types from the templates and reads capabilities", () => {
    const slot = readProviderSlots([
      entry({ reportsFailure: true, reportsProgress: true }),
    ])[0];
    expect(slot.displayName).toBe("Example Provider");
    expect(slot.enabled).toBe(true);
    expect(slot.priority).toBe(10);
    expect(slot.capabilities.supportedMediaTypes).toEqual(["movie"]);
    expect(slot.capabilities.canReportFailure).toBe(true);
    expect(slot.capabilities.canReportProgress).toBe(true);
    expect(templateFor(slot, "movie")).toBe("https://example.test/m/{id}");
    expect(templateFor(slot, "tv")).toBeNull();
    expect(slotUnavailableReason(slot, "movie")).toBeNull();
    // Movie-only configuration must not silently claim TV support.
    expect(slotUnavailableReason(slot, "tv")).toBe("No TV player URL set");
  });

  it("treats an explicit enabled:false as configured-but-disabled", () => {
    const slot = readProviderSlots([entry({ enabled: false })])[0];
    expect(isSlotConfigured(slot)).toBe(true);
    expect(slot.enabled).toBe(false);
    expect(slotUnavailableReason(slot, "movie")).toBe("Disabled");
  });

  it("reports an enabled entry with no player URL instead of failing silently", () => {
    const slot = readProviderSlots([
      entry({ movieUrl: undefined, name: "Empty" }),
    ])[0];
    expect(slotUnavailableReason(slot, "movie")).toBe("No movie player URL set");
  });

  it("lets mediaTypes narrow what an entry serves", () => {
    const slot = readProviderSlots([
      entry({ tvUrl: "https://example.test/t/{id}/{season}/{episode}", mediaTypes: ["movie"] }),
    ])[0];
    expect(slot.capabilities.supportedMediaTypes).toEqual(["movie"]);
    expect(slotUnavailableReason(slot, "tv")).toBe("Not configured for TV");
  });

  it("rejects a template it cannot frame safely, and says so", () => {
    const slot = readProviderSlots([entry({ movieUrl: "javascript:alert(1)" })])[0];
    expect(slot.movieUrlTemplate).toBeNull();
    expect(slot.configError).toContain("movieUrl");
    expect(slotUnavailableReason(slot, "movie")).toBe(slot.configError);
  });

  it("ignores blank values", () => {
    const slot = readProviderSlots([
      entry({ name: "   ", movieUrl: "  " }),
    ])[0];
    expect(slot.displayName).toBe("Provider 1");
    expect(slot.movieUrlTemplate).toBeNull();
    expect(slot.enabled).toBe(true);
  });

  it("falls back to slot order for a non-finite priority", () => {
    const slot = readProviderSlots([
      entry({ slot: 3, priority: Number.NaN }),
    ])[0];
    expect(slot.priority).toBe(30);
  });

  it("builds the postMessage origin allowlist from templates and redirects", () => {
    const [slot] = readProviderSlots([
      entry({
        movieUrl: "https://vidfast.vc/movie/{id}",
        postMessageOrigins: ["https://vidfast.pro"],
      }),
    ]);
    expect(slot.messageOrigins).toEqual(
      expect.arrayContaining([
        "https://vidfast.vc",
        "https://www.vidfast.vc",
        "https://vidfast.pro",
      ])
    );
  });

  it("derives redirect origins for the shipped Videasy entry", () => {
    const videasy = readProviderSlots().find((s) => s.id === "provider-1");
    expect(videasy?.messageOrigins).toEqual(
      expect.arrayContaining([
        "https://vidy.st",
        "https://www.vidy.st",
        "https://videasy.to",
      ])
    );
  });
});

describe("isSafePlayerUrlTemplate", () => {
  it("accepts https and same-origin paths", () => {
    expect(isSafePlayerUrlTemplate("https://example.test/p/{id}")).toBe(true);
    expect(isSafePlayerUrlTemplate("/media/mock-embed/player.html?id={id}")).toBe(true);
  });

  it("rejects script, data and protocol-relative URLs", () => {
    expect(isSafePlayerUrlTemplate("javascript:alert(1)")).toBe(false);
    expect(isSafePlayerUrlTemplate("data:text/html,<b>x</b>")).toBe(false);
    expect(isSafePlayerUrlTemplate("//example.test/p/{id}")).toBe(false);
    expect(isSafePlayerUrlTemplate("not a url")).toBe(false);
    expect(isSafePlayerUrlTemplate("")).toBe(false);
  });

  it("rejects plain http except on localhost during development", () => {
    expect(
      isSafePlayerUrlTemplate("http://example.test/p/{id}", {
        allowInsecureLocalhost: true,
      })
    ).toBe(false);
    expect(
      isSafePlayerUrlTemplate("http://localhost:3001/p/{id}", {
        allowInsecureLocalhost: true,
      })
    ).toBe(true);
    expect(
      isSafePlayerUrlTemplate("http://localhost:3001/p/{id}", {
        allowInsecureLocalhost: false,
      })
    ).toBe(false);
  });
});

// --------------------------- built-in base surface --------------------------

const SERVER: PlaybackServer = {
  id: "aurora",
  name: "Aurora",
  audioLabel: "Original audio",
  countryCode: "US",
  qualityLabel: "1080p",
  source: {
    playbackUrl: "/media/big-buck-bunny.mp4",
    type: "mp4",
    sourceLabel: "Licensed sample",
    isSample: true,
  },
};

describe("built-in playback surface", () => {
  it("is a native surface flagged as built-in, not a provider", () => {
    const builtIn = buildBuiltInCandidate({ servers: [SERVER] });
    expect(builtIn.provider.id).toBe(BUILT_IN_PLAYER_ID);
    expect(builtIn.surface.kind).toBe("native");
    expect(builtIn.provider.isBuiltIn).toBe(true);
    expect(builtIn.provider.available).toBe(true);
  });

  it("plays when it is the only candidate", () => {
    const cands = [buildBuiltInCandidate({ servers: [SERVER] })];
    expect(selectInitialCandidate(cands, "movie")?.provider.id).toBe(
      BUILT_IN_PLAYER_ID
    );
    expect(selectInitialCandidate(cands, "tv")?.provider.id).toBe(
      BUILT_IN_PLAYER_ID
    );
  });

  it("yields to any configured provider, whose priority is far lower", () => {
    const cands = [
      buildBuiltInCandidate({ servers: [SERVER] }),
      candidate(provider("provider-5", 50)),
    ];
    expect(selectInitialCandidate(cands, "movie")?.provider.id).toBe("provider-5");
  });

  it("is unavailable when there is no playable source", () => {
    const builtIn = buildBuiltInCandidate({ servers: [] });
    expect(builtIn.provider.available).toBe(false);
    expect(builtIn.provider.unavailableReason).toBe("No playable source");
    expect(selectInitialCandidate([builtIn], "movie")).toBeNull();
  });

  it("is never auto-switched away from (it reports no failures)", () => {
    const cands = [
      buildBuiltInCandidate({ servers: [SERVER] }),
      candidate(provider("provider-1", 10)),
    ];
    expect(canAutoFallback(cands[0].provider)).toBe(false);
    expect(selectFallbackCandidate(cands, "movie", BUILT_IN_PLAYER_ID)).toBeNull();
  });
});

// ------------------------------ switch targets ------------------------------

describe("switchable candidates", () => {
  it("offers configured providers but never the built-in surface", () => {
    const cands = [
      buildBuiltInCandidate({ servers: [SERVER] }),
      candidate(provider("provider-1", 10)),
      candidate(provider("provider-2", 20)),
    ];
    expect(playableCandidates(cands, "movie").map((c) => c.provider.id)).toEqual([
      "provider-1",
      "provider-2",
      BUILT_IN_PLAYER_ID,
    ]);
    expect(switchableCandidates(cands, "movie").map((c) => c.provider.id)).toEqual([
      "provider-1",
      "provider-2",
    ]);
  });

  it("is empty when only the built-in surface can play", () => {
    const cands = [buildBuiltInCandidate({ servers: [SERVER] })];
    expect(switchableCandidates(cands, "movie")).toEqual([]);
  });

  it("does not fall back onto the built-in surface", () => {
    const cands = [
      buildBuiltInCandidate({ servers: [SERVER] }),
      candidate(provider("provider-1", 10, { capabilities: CAPS({ canReportFailure: true }) })),
    ];
    // provider-1 reports failures, but the only thing left is the built-in
    // surface — so there is nothing to switch to and the error surfaces instead.
    expect(selectFallbackCandidate(cands, "movie", "provider-1")).toBeNull();
  });

  it("falls back between providers, skipping the built-in surface", () => {
    const cands = [
      buildBuiltInCandidate({ servers: [SERVER] }),
      candidate(provider("provider-1", 10, { capabilities: CAPS({ canReportFailure: true }) })),
      candidate(provider("provider-2", 20)),
    ];
    expect(
      selectFallbackCandidate(cands, "movie", "provider-1")?.provider.id
    ).toBe("provider-2");
  });
});

// ------------------------------ end-to-end plan -----------------------------

describe("getPlaybackPlan", () => {
  it("lists every movie-capable provider from the catalogue, built-in last", async () => {
    const plan = await getPlaybackPlan("movie", 603);
    expect(plan.providers.map((p) => p.id)).toEqual([
      "provider-5", // VidBolt      priority 10
      "provider-7", // VidRift      20
      "provider-2", // Filmu        30
      "provider-1", // Videasy      40
      "provider-3", // VidRock      50
      "provider-4", // VidLink      60
      "provider-6", // VsEmbed      80
      "provider-9", // VidFast      90
      "provider-10", // Vidcore     100
      "provider-11", // VidNest    110
      "provider-12", // Cineverse  120
      "provider-13", // GD Mirror  130
      "provider-14", // VidOut     140
    ]);
    // VidReal publishes no movie endpoint, so it must not appear at all.
    expect(plan.providers.some((p) => p.id === "provider-8")).toBe(false);
    expect(plan.providers.some((p) => p.isBuiltIn)).toBe(false);
    // The built-in sample surface is a candidate, just never an advertised one.
    expect(plan.candidates[plan.candidates.length - 1].provider.id).toBe(
      BUILT_IN_PLAYER_ID
    );
    expect(selectInitialCandidate(plan.candidates, "movie")?.provider.id).toBe(
      "provider-5"
    );
  });

  it("expands the default provider's movie template and carries its allowlist", async () => {
    const plan = await getPlaybackPlan("movie", 603);
    const initial = selectInitialCandidate(plan.candidates, "movie");
    expect(initial?.provider.id).toBe("provider-5");
    if (initial?.surface.kind !== "embed") throw new Error("expected an embed surface");
    expect(expandTemplate(initial.surface.urlTemplate, { id: 603 })).toBe(
      "https://vidbolt.xyz/movie/603"
    );
    expect(initial.surface.allowedOrigins).toContain("https://vidbolt.xyz");
  });

  it("lists all fourteen providers on a TV page and expands episode coordinates", async () => {
    const plan = await getPlaybackPlan("tv", 1399, 2, 5);
    expect(plan.providers).toHaveLength(14);
    expect(plan.providers.some((p) => p.id === "provider-8")).toBe(true);

    const videasy = plan.candidates.find((c) => c.provider.id === "provider-1");
    if (videasy?.surface.kind !== "embed") throw new Error("expected an embed surface");
    expect(
      expandTemplate(videasy.surface.urlTemplate, { id: 1399, season: 2, episode: 5 })
    ).toBe(
      "https://vidy.st/tv/1399/2/5?autoplay=true&nextEpisode=true&autoplayNextEpisode=true&episodeSelector=true&overlay=true"
    );
  });

  it("lists only anime-capable providers and gates TMDB-based ones", async () => {
    const plan = await getPlaybackPlan("anime", 21, 1, 1, {
      animeMovie: false,
      animeTmdbId: null,
    });
    expect(plan.providers.map((p) => p.id)).toEqual([
      "provider-5",
      "provider-7",
      "provider-2",
      "provider-1",
      "provider-4",
      "provider-11",
      "provider-12",
      "provider-13",
      "provider-14",
    ]);
    const cineverse = plan.providers.find((p) => p.id === "provider-12");
    expect(cineverse?.available).toBe(false);
    expect(cineverse?.unavailableReason).toMatch(/tmdb/i);
    // Anime has no bundled sample surface.
    expect(plan.candidates.every((c) => !c.provider.isBuiltIn)).toBe(true);
  });

  it("rides the movie endpoint for an anime film with a TMDB match", async () => {
    const plan = await getPlaybackPlan("anime", 508883, 1, 1, {
      animeMovie: true,
      animeTmdbId: 508883,
    });
    const videasy = plan.candidates.find((c) => c.provider.id === "provider-1");
    if (videasy?.surface.kind !== "embed") throw new Error("expected an embed surface");
    expect(
      expandTemplate(videasy.surface.urlTemplate, {
        id: 508883,
        tmdbId: 508883,
        season: 1,
        episode: 1,
      })
    ).toBe("https://vidy.st/movie/508883?autoplay=true&overlay=true");
  });
});
