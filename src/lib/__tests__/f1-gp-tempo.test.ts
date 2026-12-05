import { afterEach, describe, expect, it, vi } from "vitest";
import type { F1Session } from "@/lib/f1";

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

function mockFetch(routes: Record<string, unknown>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const body = routes[url.pathname.replace("/api", "")];
    if (body == null) return json({ error: url.pathname });
    // The laps endpoint is queried once per driver.
    if (url.pathname === "/api/laps") {
      const laps = body as Record<string, unknown>;
      return json(laps[url.searchParams.get("driver") ?? ""] ?? []);
    }
    return json(body);
  });
}

function session(overrides: Partial<F1Session>): F1Session {
  return {
    session_key: 1,
    session_name: "Race",
    session_type: "Race",
    meeting_key: 1,
    location: "São Paulo",
    country_name: "Brazil",
    country_code: "BRA",
    date_start: "2026-11-08T17:00:00.000Z",
    date_end: "2026-11-08T19:00:00.000Z",
    year: 2026,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("GP-Tempo results mapping", () => {
  it("uses the cumulative session clock for race gaps, not summed lap times", async () => {
    const events = [
      {
        RoundNumber: 21,
        EventName: "São Paulo Grand Prix",
        EventDate: "08/11/2026, 00:00:00",
        Location: "São Paulo",
        Country: "Brazil",
        Sessions: [
          { SessionId: 5, SessionName: "Race", ResultsAvailable: true, QualiLike: false },
        ],
      },
    ];
    const results = [
      { Position: 1, Driver: "NOR", Colour: "F47600", DriverNumber: "1", HasLaps: true },
      { Position: 2, Driver: "VER", Colour: "4781D7", DriverNumber: "3", HasLaps: true },
      { Position: 3, Driver: "HAD", Colour: "4781D7", DriverNumber: "6", HasLaps: true },
    ];
    const lap = (lapNumber: number, time: number, lapTime: number | null) => ({
      LapNumber: lapNumber,
      Time: time,
      LapTime: lapTime,
      Sector1Time: 22,
      Sector2Time: 45,
      Sector3Time: 18,
      SpeedST: 250,
      Compound: "MEDIUM",
      Team: "McLaren",
      LapStartDate: "08/11/2026, 18:00:00",
      Deleted: false,
      IsAccurate: true,
    });
    const laps: Record<string, unknown> = {
      NOR: [lap(1, 200, null), lap(2, 285, 85)],
      VER: [lap(1, 210, null), lap(2, 299.602, 89.602)],
      HAD: [lap(1, 205, null), lap(2, 290, 85)],
    };
    vi.stubGlobal(
      "fetch",
      mockFetch({
        "/events": events,
        "/results": results,
        "/laps": laps,
      })
    );
    const { getGpTempoResults } = await import("@/lib/f1-gp-tempo");

    const payload = await getGpTempoResults(
      session({ session_key: 900001, meeting_key: 21 })
    );

    expect(payload?.results).toHaveLength(3);
    // HAD's cumulative time beats VER's, so the pre-penalty result order is
    // corrected to the official running order.
    expect(payload?.results.map((row) => row.acronym)).toEqual(["NOR", "HAD", "VER"]);
    expect(payload?.finalGap[6]).toBeCloseTo(5, 3);
    expect(payload?.finalGap[3]).toBeCloseTo(14.602, 3);
    expect(payload?.finalGap[1]).toBe(0);
    expect(payload?.results[0].headshotUrl).toContain("media.formula1.com");
    expect(payload?.results[0].laps).toHaveLength(2);
    expect(payload?.results[0].best).toBe(85);
  });

  it("keeps practice/qualifying gaps as the best-lap difference", async () => {
    const events = [
      {
        RoundNumber: 21,
        EventName: "São Paulo Grand Prix",
        EventDate: "08/11/2026, 00:00:00",
        Location: "São Paulo",
        Country: "Brazil",
        Sessions: [
          { SessionId: 4, SessionName: "Qualifying", ResultsAvailable: true, QualiLike: true },
        ],
      },
    ];
    const results = [
      { Position: 1, Driver: "NOR", Colour: "F47600", DriverNumber: "1", HasLaps: true },
      { Position: 2, Driver: "VER", Colour: "4781D7", DriverNumber: "3", HasLaps: true },
    ];
    const lap = (lapNumber: number, lapTime: number) => ({
      LapNumber: lapNumber,
      Time: lapNumber * 100,
      LapTime: lapTime,
      Sector1Time: 22,
      Sector2Time: 45,
      Sector3Time: 18,
      SpeedST: 250,
      Compound: "SOFT",
      Team: "McLaren",
      LapStartDate: "08/11/2026, 18:00:00",
      Deleted: false,
      IsAccurate: true,
    });
    vi.stubGlobal(
      "fetch",
      mockFetch({
        "/events": events,
        "/results": results,
        "/laps": { NOR: [lap(10, 72.983)], VER: [lap(10, 73.131)] },
      })
    );
    const { getGpTempoResults } = await import("@/lib/f1-gp-tempo");

    const payload = await getGpTempoResults(
      session({
        session_key: 900002,
        session_name: "Qualifying",
        session_type: "Qualifying",
        year: 2025,
      })
    );

    expect(payload?.finalGap[3]).toBeCloseTo(0.148, 3);
    expect(payload?.results[0].officialGap).toBeNull();
    expect(payload?.results[0].headshotUrl).toContain("media.formula1.com");
  });
});

describe("GP-Tempo telemetry mapping", () => {
  it("maps samples, sector distances, circuit path and brake percentages", async () => {
    const events = [
      {
        RoundNumber: 21,
        EventName: "São Paulo Grand Prix",
        EventDate: "08/11/2026, 00:00:00",
        Location: "São Paulo",
        Country: "Brazil",
        Sessions: [
          { SessionId: 4, SessionName: "Qualifying", ResultsAvailable: true, QualiLike: true },
        ],
      },
    ];
    const results = [
      { Position: 1, Driver: "NOR", Colour: "F47600", DriverNumber: "1", HasLaps: true },
    ];
    const laps = [
      {
        LapNumber: 10,
        Time: 1000,
        LapTime: 80,
        Sector1Time: 30,
        Sector2Time: 50,
        Sector3Time: 20,
        SpeedST: 250,
        Compound: "SOFT",
        Team: "McLaren",
        LapStartDate: "08/11/2026, 18:00:00",
        Deleted: false,
        IsAccurate: true,
      },
    ];
    const telemetry = {
      LapNumber: 10,
      id: "2026_21_4_NOR",
      Distance: [0, 100, 200],
      Speed: [100, 200, 300],
      Throttle: [100, 50, 0],
      Brake: [0, 1, 0],
      Gear: [7, 8, 8],
      RPM: [1000, 2000, 3000],
      DRS: [0, 12, 0],
      Time: [0, 10, 20],
      TrackMap: [
        { x: 0, y: 0 },
        { x: 10, y: 10 },
        { x: 20, y: 0 },
      ],
      LapTime: 80,
      Sector1Time: 30,
      Sector2Time: 50,
      TeamColour: "F47600",
    };
    vi.stubGlobal(
      "fetch",
      mockFetch({
        "/events": events,
        "/results": results,
        "/laps": { NOR: laps },
        "/telemetry": telemetry,
        "/circuit": {
          Rotation: 0,
          Corners: [{ Number: 1, X: 0, Y: 0, Distance: 0 }],
        },
      })
    );
    const { getGpTempoLapTelemetry } = await import("@/lib/f1-gp-tempo");

    const payload = await getGpTempoLapTelemetry(
      session({
        session_key: 900003,
        session_name: "Qualifying",
        session_type: "Qualifying",
        year: 2024,
      }),
      [{ driverNumber: 1, lap: 10, sessionKey: 900003, colour: "#F47600" }]
    );

    expect(payload?.picks).toHaveLength(1);
    const pick = payload?.picks[0];
    expect(pick?.samples).toHaveLength(3);
    expect(pick?.samples.map((sample) => sample.speed)).toEqual([100, 200, 300]);
    expect(pick?.samples.map((sample) => sample.brake)).toEqual([0, 100, 0]);
    expect(pick?.samples.map((sample) => sample.drs)).toEqual([0, 12, 0]);
    expect(pick?.sectorDistances.every((distance) => distance != null)).toBe(true);
    expect(payload?.path?.x).toHaveLength(3);
    expect(payload?.path?.corners).toHaveLength(1);
    expect(pick?.lapTime).toBe(80);
  });
});
