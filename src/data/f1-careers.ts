// Career records for the current grid.
//
// Jolpica rate-limits Cloudflare's shared egress, which left the driver profile
// showing zero starts/wins/podiums/poles. These are the drivers' official
// Formula One career totals, captured from their Wikipedia infoboxes after the
// 2026 season. Seasons/teams are kept when a cached Jolpica lookup had them.
export interface BundledCareer {
  starts: number;
  wins: number;
  podiums: number;
  poles: number;
  seasons: number[];
  teams: { id: string; name: string }[];
  firstSeason: number | null;
  lastSeason: number | null;
}

export const F1_DRIVER_CAREERS: Record<string, BundledCareer> = {
  "antonelli": {
    starts: 46, wins: 10, podiums: 20, poles: 7,
    seasons: [2024, 2025, 2026],
    teams: [{ id: "mercedes", name: "Mercedes" }],
    firstSeason: 2025, lastSeason: 2026,
  },
  "max_verstappen": {
    starts: 255, wins: 75, podiums: 140, poles: 51,
    seasons: [2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026],
    teams: [{ id: "red_bull", name: "Red Bull" }, { id: "toro_rosso", name: "Toro Rosso" }],
    firstSeason: 2015, lastSeason: 2026,
  },
  "russell": {
    starts: 174, wins: 8, podiums: 33, poles: 13,
    seasons: [],
    teams: [],
    firstSeason: 2019, lastSeason: 2026,
  },
  "hamilton": {
    starts: 402, wins: 106, podiums: 209, poles: 105,
    seasons: [],
    teams: [],
    firstSeason: 2007, lastSeason: 2026,
  },
  "norris": {
    starts: 173, wins: 14, podiums: 51, poles: 20,
    seasons: [],
    teams: [],
    firstSeason: 2019, lastSeason: 2026,
  },
  "leclerc": {
    starts: 193, wins: 9, podiums: 56, poles: 27,
    seasons: [],
    teams: [],
    firstSeason: 2018, lastSeason: 2026,
  },
  "piastri": {
    starts: 90, wins: 9, podiums: 30, poles: 6,
    seasons: [],
    teams: [],
    firstSeason: 2023, lastSeason: 2026,
  },
  "hadjar": {
    starts: 42, wins: 0, podiums: 4, poles: 1,
    seasons: [2025, 2026],
    teams: [{ id: "rb", name: "RB F1 Team" }, { id: "red_bull", name: "Red Bull" }],
    firstSeason: 2025, lastSeason: 2026,
  },
  "lawson": {
    starts: 57, wins: 0, podiums: 0, poles: 0,
    seasons: [2023, 2024, 2025, 2026],
    teams: [{ id: "alphatauri", name: "AlphaTauri" }, { id: "rb", name: "RB F1 Team" }, { id: "red_bull", name: "Red Bull" }],
    firstSeason: 2023, lastSeason: 2026,
  },
  "gasly": {
    starts: 199, wins: 1, podiums: 5, poles: 1,
    seasons: [],
    teams: [],
    firstSeason: 2017, lastSeason: 2026,
  },
  "arvid_lindblad": {
    starts: 21, wins: 0, podiums: 0, poles: 0,
    seasons: [],
    teams: [],
    firstSeason: 2026, lastSeason: 2026,
  },
  "colapinto": {
    starts: 48, wins: 0, podiums: 0, poles: 0,
    seasons: [],
    teams: [],
    firstSeason: 2024, lastSeason: 2026,
  },
  "bearman": {
    starts: 49, wins: 0, podiums: 0, poles: 0,
    seasons: [],
    teams: [],
    firstSeason: 2024, lastSeason: 2026,
  },
  "bortoleto": {
    starts: 45, wins: 0, podiums: 0, poles: 0,
    seasons: [2025, 2026],
    teams: [],
    firstSeason: 2025, lastSeason: 2026,
  },
  "hulkenberg": {
    starts: 271, wins: 0, podiums: 1, poles: 1,
    seasons: [2010, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2022, 2023, 2024, 2025, 2026],
    teams: [{ id: "aston_martin", name: "Aston Martin" }, { id: "audi", name: "Audi" }, { id: "force_india", name: "Force India" }, { id: "haas", name: "Haas F1 Team" }, { id: "racing_point", name: "Racing Point" }, { id: "renault", name: "Renault" }, { id: "sauber", name: "Sauber" }, { id: "williams", name: "Williams" }],
    firstSeason: 2010, lastSeason: 2026,
  },
  "sainz": {
    starts: 251, wins: 4, podiums: 29, poles: 6,
    seasons: [],
    teams: [{ id: "ferrari", name: "Ferrari" }, { id: "mclaren", name: "McLaren" }, { id: "renault", name: "Renault" }, { id: "toro_rosso", name: "Toro Rosso" }, { id: "williams", name: "Williams" }],
    firstSeason: 2015, lastSeason: 2026,
  },
  "ocon": {
    starts: 198, wins: 1, podiums: 4, poles: 0,
    seasons: [2016, 2017, 2018, 2020, 2021, 2022, 2023, 2024, 2025, 2026],
    teams: [],
    firstSeason: 2016, lastSeason: 2026,
  },
  "alonso": {
    starts: 447, wins: 32, podiums: 106, poles: 22,
    seasons: [],
    teams: [],
    firstSeason: 2001, lastSeason: 2026,
  },
  "albon": {
    starts: 148, wins: 0, podiums: 2, poles: 0,
    seasons: [],
    teams: [],
    firstSeason: 2019, lastSeason: 2026,
  },
  "tsunoda": {
    starts: 114, wins: 0, podiums: 0, poles: 0,
    seasons: [],
    teams: [],
    firstSeason: 2021, lastSeason: 2026,
  },
  "ryo_hirakawa": {
    starts: 1, wins: 0, podiums: 0, poles: 0,
    seasons: [2025, 2026],
    teams: [{ id: "alpine", name: "Alpine F1 Team" }, { id: "haas", name: "Haas F1 Team" }],
    firstSeason: 2026, lastSeason: 2026,
  },
  "stroll": {
    starts: 211, wins: 0, podiums: 3, poles: 1,
    seasons: [2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026],
    teams: [{ id: "aston_martin", name: "Aston Martin" }, { id: "racing_point", name: "Racing Point" }, { id: "williams", name: "Williams" }],
    firstSeason: 2017, lastSeason: 2026,
  },
  "bottas": {
    starts: 267, wins: 10, podiums: 67, poles: 20,
    seasons: [2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2026],
    teams: [],
    firstSeason: 2013, lastSeason: 2026,
  },
  "perez": {
    starts: 303, wins: 6, podiums: 39, poles: 3,
    seasons: [],
    teams: [],
    firstSeason: 2011, lastSeason: 2026,
  },
  "rafael_camara": {
    starts: 3, wins: 0, podiums: 0, poles: 0,
    seasons: [],
    teams: [],
    firstSeason: 2026, lastSeason: 2026,
  },
};
