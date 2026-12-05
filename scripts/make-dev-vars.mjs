// Generate .dev.vars (local-only, gitignored) from .env.local for `wrangler dev`.
//
// Only the variables the Worker actually reads are copied. In particular the
// service-role key is deliberately never written: the Worker only needs the
// public anon key plus the Supabase URL, and a service-role credential in a
// request-serving runtime is an unnecessary blast radius.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { root } from "./load-env.mjs";

const ALLOWED = [
  "TMDB_API_KEY",
  // Provider/server lists are numbered in the environment: VIDEO_PROVIDER_1_*
  // (14 entries) and CRICKET_SERVER_N_* (10 entries). They are matched by
  // prefix below rather than enumerated, so adding a provider needs no change
  // here.
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "SITE_URL",
  "JOLPICA_BASE",
  "OPENSUBTITLES_API_KEY",
  "OPENSUBTITLES_USERNAME",
  "OPENSUBTITLES_PASSWORD",
  "OPENSUBTITLES_APP_NAME",
  "MOCTALE_COOKIE",
];

const source = path.join(root, ".env.local");
if (!existsSync(source)) {
  console.error("[dev-vars] .env.local not found — nothing to copy");
  process.exit(1);
}

const values = new Map();
for (const rawLine of readFileSync(source, "utf8").split(/\r?\n/)) {
  const line = rawLine.trim();
  if (!line || line.startsWith("#")) continue;
  const eq = line.indexOf("=");
  if (eq <= 0) continue;
  const key = line.slice(0, eq).trim();
  const numbered =
    /^VIDEO_PROVIDER_\d+_/.test(key) || /^CRICKET_SERVER_\d+_/.test(key) || /^F1_SERVER_\d+_/.test(key);
  if (!ALLOWED.includes(key) && !numbered) continue;
  let value = line.slice(eq + 1).trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  values.set(key, value);
}

// .dev.vars uses dotenv syntax; quote so values containing # or spaces survive.
const lines = [...values.entries()].map(
  ([key, value]) => `${key}="${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`
);
writeFileSync(path.join(root, ".dev.vars"), `${lines.join("\n")}\n`);

const providerKeys = [...values.keys()].filter((key) => /^VIDEO_PROVIDER_\d+_/.test(key));
const cricketKeys = [...values.keys()].filter((key) => /^CRICKET_SERVER_\d+_/.test(key));
console.log(
  `[dev-vars] wrote ${values.size} variable(s) — ${new Set(providerKeys.map((k) => k.split("_")[2])).size} video provider(s), ${new Set(cricketKeys.map((k) => k.split("_")[2])).size} cricket server(s)`
);
for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "TMDB_API_KEY"]) {
  console.log(`[dev-vars] ${key}: ${values.has(key) ? "set" : "MISSING"}`);
}
