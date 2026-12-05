import { describe, expect, it } from "vitest";
import { mapLiveTiming, type LiveTimingSnapshot } from "@/lib/f1-live-timing";

const snapshot: LiveTimingSnapshot = {
  SessionInfo: {
    Key: 11432,
    Name: "Qualifying",
    Type: "Qualifying",
    StartDate: "2026-12-05T18:00:00",
    EndDate: "2026-12-05T19:00:00",
    GmtOffset: "04:00:00",
    SessionStatus: "Started",
    Meeting: {
      Key: 1302,
      Location: "Yas Marina",
      Country: { Code: "UAE", Name: "United Arab Emirates" },
    },
  },
  DriverList: {
    "1": {
      RacingNumber: "1",
      Tla: "NOR",
      FullName: "Lando NORRIS",
      TeamName: "McLaren",
      TeamColour: "F47600",
    },
    "3": {
      RacingNumber: "3",
      Tla: "VER",
      FullName: "Max VERSTAPPEN",
      TeamName: "Red Bull Racing",
      TeamColour: "4781D7",
    },
  },
  TimingData: {
    Lines: {
      "1": {
        Position: "1",
        BestLapTime: { Value: "1:24.309" },
        BestLapTimes: [
          { Value: "1:25.303", Lap: 2 },
          { Value: "1:24.309", Lap: 16 },
        ],
        Stats: [{ TimeDiffToFastest: "" }],
        NumberOfLaps: 16,
      },
      "3": {
        Position: "2",
        BestLapTime: { Value: "1:24.534" },
        BestLapTimes: [{ Value: "1:24.534", Lap: 10 }],
        Stats: [{ TimeDiffToFastest: "+0.225" }],
        NumberOfLaps: 15,
      },
    },
  },
  TimingAppData: {
    Lines: {
      "1": {
        Stints: [
          { Compound: "SOFT", TotalLaps: 8 },
          { Compound: "SOFT", TotalLaps: 8 },
        ],
      },
      "3": { Stints: [{ Compound: "MEDIUM", TotalLaps: 15 }] },
    },
  },
  WeatherData: { AirTemp: "24.9", TrackTemp: "27.9", Humidity: "69.1" },
};

describe("mapLiveTiming", () => {
  it("maps the official timing tower to the session payload", () => {
    const payload = mapLiveTiming(snapshot, 11432);
    expect(payload).not.toBeNull();
    expect(payload?.session.session_key).toBe(11432);
    expect(payload?.session.meeting_key).toBe(1302);
    expect(payload?.session.date_start).toBe("2026-12-05T14:00:00.000Z");
    expect(payload?.isLive).toBe(true);
    expect(payload?.results.map((row) => row.acronym)).toEqual(["NOR", "VER"]);
    expect(payload?.results[0].best).toBeCloseTo(84.309, 3);
    expect(payload?.results[1].best).toBeCloseTo(84.534, 3);
    expect(payload?.results[0].stints).toEqual([
      { compound: "SOFT", lapStart: 1, lapEnd: 8, laps: 8 },
      { compound: "SOFT", lapStart: 9, lapEnd: 16, laps: 8 },
    ]);
    expect(payload?.results[1].officialGap).toBeCloseTo(0.225, 3);
    expect(payload?.finalGap[3]).toBeCloseTo(0.225, 3);
    expect(payload?.sessionBest).toBeCloseTo(84.309, 3);
    expect(payload?.maxLap).toBe(16);
    expect(payload?.weather[0].airTemperature).toBe(24.9);
  });

  it("does not serve a snapshot for another session", () => {
    expect(mapLiveTiming(snapshot, 9999)).toBeNull();
  });
});
