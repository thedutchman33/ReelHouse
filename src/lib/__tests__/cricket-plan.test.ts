import { describe, expect, it } from "vitest";
import {
  buildCricketPlaybackPlan,
  CRICKET_EMBED_SANDBOX,
  CRICKET_NESTED_ORIGINS,
  getCricketEmbedAllowlist,
  readCricketServers,
  type CricketServerConfig,
} from "@/lib/cricket-playback";
import { CRICKET_EMBED_PATH } from "@/lib/cricket-embed";
import { getPlaybackServers } from "@/lib/providers";

// ---------------------------------------------------------------------------
// Cricket plan tests. The server list is a checked-in catalogue, so these cover
// both the pure builder and the catalogue reader. The important invariant: the
// iframe never points at a source page directly — every playable candidate is
// the same-origin sanitizer, with the source URL encoded in its query.
// ---------------------------------------------------------------------------

describe("cricket server catalogue", () => {
  it("ships all ten servers, enabled, in priority order", () => {
    const servers = readCricketServers();
    expect(servers).toHaveLength(10);
    expect(servers.map((server) => server.id)).toEqual(
      Array.from({ length: 10 }, (_, i) => `cricket-${i + 1}`)
    );
    expect(servers.map((server) => server.name)).toEqual([
      "Sony Liv - HIN",
      "Sony Liv - ENG",
      "Prime Hindi",
      "Prime English",
      "TNT Sports 2",
      "Liv - ENG",
      "Willow - ENG",
      "Willow Sports",
      "Trend48 - Sky Sports Cricket",
      "Trend48 - Willow 2",
    ]);
    expect(servers.map((server) => server.priority)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(servers.every((server) => server.enabled !== false)).toBe(true);
  });

  it("does not read the legacy numbered environment variables", () => {
    process.env.CRICKET_SERVER_1_NAME = "From env";
    process.env.CRICKET_SERVER_11_URL = "https://env.test/live";
    try {
      const servers = readCricketServers();
      expect(servers).toHaveLength(10);
      expect(servers[0].name).toBe("Sony Liv - HIN");
    } finally {
      delete process.env.CRICKET_SERVER_1_NAME;
      delete process.env.CRICKET_SERVER_11_URL;
    }
  });

  it("marks an entry whose mediaTypes excludes cricket as disabled", () => {
    const [server] = readCricketServers([
      {
        id: "cricket-x",
        name: "Wrong type",
        url: "https://example.test/live",
        priority: 10,
        mediaTypes: ["movie"],
      },
    ]);
    expect(server.enabled).toBe(false);
    expect(server.note).toMatch(/cricket/i);
  });

  it("honours an explicit disable and priority", () => {
    const servers = readCricketServers([
      {
        id: "cricket-1",
        name: "Later",
        url: "https://example.test/live",
        priority: 200,
      },
      {
        id: "cricket-2",
        name: "Off",
        url: "https://example.test/off",
        priority: 20,
        enabled: false,
      },
    ]);
    expect(servers[0].priority).toBe(200);
    expect(servers[1].enabled).toBe(false);
  });

  it("omits an entry with no configuration at all", () => {
    const servers = readCricketServers([
      { id: "empty", name: "", url: "", priority: 10 },
      { id: "cricket-1", name: "One", url: "https://example.test/1", priority: 20 },
    ]);
    expect(servers.map((server) => server.id)).toEqual(["cricket-1"]);
  });

  it("builds the allowlist from configured origins plus known nested players", () => {
    const origins = getCricketEmbedAllowlist(
      readCricketServers([
        { id: "cricket-1", name: "One", url: "https://newball.pages.dev/HIN", priority: 10 },
        { id: "cricket-2", name: "Two", url: "https://dekhobhai.pages.dev/HIN", priority: 20 },
        { id: "cricket-3", name: "Unsafe", url: "javascript:alert(1)", priority: 30 },
      ])
    );
    for (const origin of CRICKET_NESTED_ORIGINS) {
      expect(origins.has(origin)).toBe(true);
    }
    expect(origins.has("https://newball.pages.dev")).toBe(true);
    expect(origins.has("javascript:alert(1)")).toBe(false);
  });
});

describe("cricket playback plan", () => {
  const servers: CricketServerConfig[] = [
    {
      id: "cricket-1",
      name: "Ready",
      url: "https://newball.pages.dev/HIN",
      priority: 10,
    },
    {
      id: "cricket-2",
      name: "Missing URL",
      url: "",
      priority: 20,
    },
    {
      id: "cricket-3",
      name: "Unsafe",
      url: "javascript:alert(1)",
      priority: 30,
    },
    {
      id: "cricket-4",
      name: "Plain HTTP",
      url: "http://example.test/live",
      priority: 40,
    },
    {
      id: "cricket-5",
      name: "Off",
      url: "https://example.test/off",
      priority: 50,
      enabled: false,
      note: "Source is between events",
    },
  ];

  const plan = buildCricketPlaybackPlan(servers);

  it("keeps every configured row but only playable ones become candidates", () => {
    expect(plan.providers).toHaveLength(servers.length);
    expect(plan.candidates.map((candidate) => candidate.provider.id)).toEqual([
      "cricket-1",
    ]);
    expect(plan.providers.every((provider) => !provider.isBuiltIn)).toBe(true);
    expect(plan.providers[4].unavailableReason).toBe("Source is between events");
    expect(plan.providers[1].unavailableReason).toMatch(/no stream url/i);
    expect(plan.providers[2].unavailableReason).toMatch(/https/i);
    expect(plan.providers[3].unavailableReason).toMatch(/https/i);
  });

  it("frames the sanitizer, not the source page", () => {
    const [candidate] = plan.candidates;
    expect(candidate.surface.kind).toBe("embed");
    if (candidate.surface.kind !== "embed") return;

    expect(candidate.surface.urlTemplate.startsWith(`${CRICKET_EMBED_PATH}?url=`)).toBe(
      true
    );
    expect(candidate.surface.urlTemplate).toContain(
      encodeURIComponent("https://newball.pages.dev/HIN")
    );
    expect(candidate.surface.urlTemplate).not.toContain("newball.pages.dev/HIN");
    expect(candidate.surface.sandbox).toBe(CRICKET_EMBED_SANDBOX);
  });

  it("marks the plan as cricket-only", () => {
    for (const provider of plan.providers) {
      expect(provider.surface).toBe("embed");
      expect(provider.capabilities.supportedMediaTypes).toEqual(["cricket"]);
      expect(provider.capabilities.canReportProgress).toBe(false);
      expect(provider.capabilities.canReportFailure).toBe(false);
    }
  });

  it("never falls back to the bundled sample clips", async () => {
    await expect(getPlaybackServers("cricket", 1)).resolves.toEqual([]);
  });
});
