// ---------------------------------------------------------------------------
// Cricket live server catalogue.
//
// Plain TypeScript config, NOT an environment file, read only by server code
// (src/lib/cricket-playback.ts). It replaces the numbered
// `CRICKET_SERVER_N_*` environment variables, which cost ten env slots in a
// Cloudflare Workers deployment for purely public data: each URL is proxied
// into a same-origin iframe, so it is visible in the page anyway.
//
// To add a server: append an entry with a unique `id`, a unique `priority`
// and the source page URL. To retire one without losing it from the picker,
// set `enabled: false` and explain why in `note`.
//
// The URL is a SOURCE PAGE, never an iframe target: the cricket page points
// every candidate at /api/cricket/embed, which fetches the page server-side
// and strips its funnel scripts.
// ---------------------------------------------------------------------------

export interface CricketServerConfig {
  /** Stable selection id — never reused for a different service. */
  id: string;
  /** Name shown in the Servers picker. */
  name: string;
  /** Source page URL (absolute https://). Empty means "not supplied". */
  url: string;
  /** Commentary/UI language of the feed, for operators reading this file. */
  language?: string;
  /** Lower sorts first; the first enabled entry is the default server. */
  priority: number;
  /** Omitted means enabled. */
  enabled?: boolean;
  /**
   * Media types this row may serve. Omitted means cricket. Kept because a
   * misconfigured row should stay visible in the picker with a reason.
   */
  mediaTypes?: readonly string[];
  /** Why a disabled entry cannot be selected. */
  note?: string;
}

export const CRICKET_SERVERS = [
  {
    id: "cricket-1",
    name: "Star Sports 2 - HIN",
    url: "https://tslinks.pages.dev/?id=hindi",
    language: "Hindi",
    priority: 1,
    mediaTypes: ["cricket"],
  },
  {
    id: "cricket-2",
    name: "Sony Liv - ENG",
    url: "https://ci365.pages.dev/ENG2",
    language: "English",
    priority: 2,
    mediaTypes: ["cricket"],
  },
  {
    id: "cricket-3",
    name: "Prime Hindi",
    url: "https://ci365.pages.dev/PHINDI",
    language: "Hindi",
    priority: 3,
    mediaTypes: ["cricket"],
  },
  {
    id: "cricket-4",
    name: "Prime English",
    url: "https://ci365.pages.dev/PENGLISH",
    language: "English",
    priority: 4,
    mediaTypes: ["cricket"],
  },
  {
    id: "cricket-5",
    name: "TNT Sports 2",
    url: "https://ci365.pages.dev/TNT3",
    language: "English",
    priority: 5,
    mediaTypes: ["cricket"],
  },
  {
    id: "cricket-6",
    name: "Liv - ENG",
    url: "https://ci365.pages.dev/Willow",
    language: "English",
    priority: 6,
    mediaTypes: ["cricket"],
  },
  {
    id: "cricket-7",
    name: "Willow - ENG",
    url: "https://insider365.pages.dev/All",
    language: "English",
    priority: 7,
    mediaTypes: ["cricket"],
  },
  {
    id: "cricket-8",
    name: "Willow Sports",
    url: "https://insider365.pages.dev/A1/",
    language: "English",
    priority: 8,
    mediaTypes: ["cricket"],
  },
  {
    id: "cricket-9",
    name: "Trend48 - Sky Sports Cricket",
    url: "https://trend48.st/live-tv?ch=skysportscricket-uk",
    language: "English",
    priority: 9,
    mediaTypes: ["cricket"],
  },
  {
    id: "cricket-10",
    name: "Trend48 - Willow 2",
    url: "https://trend48.st/live-tv?ch=willow2-usa",
    language: "English",
    priority: 10,
    mediaTypes: ["cricket"],
  },
] as const satisfies readonly CricketServerConfig[];

/** Compile-time guard against a duplicate selection id. */
const _uniqueIds: Set<string> = new Set(CRICKET_SERVERS.map((server) => server.id));
if (_uniqueIds.size !== CRICKET_SERVERS.length) {
  throw new Error("CRICKET_SERVERS contains a duplicate id");
}
