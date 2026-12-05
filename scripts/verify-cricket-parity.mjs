// ---------------------------------------------------------------------------
// Parity check: the Worker's split-data endpoints vs the original Node loader.
//
// Bundles src/lib/cricket/stats-db.ts for Node, calls it directly, and compares
// the JSON it returns with what the running Worker serves. This is the evidence
// that splitting the index changed only the storage, not the numbers.
//
//   node scripts/verify-cricket-parity.mjs [baseUrl]
// ---------------------------------------------------------------------------
import { build } from "esbuild";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const base = process.argv[2] ?? "http://127.0.0.1:8788";

async function loadNodeStats() {
  const dir = path.join(root, ".tmp", "parity");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "server-only.ts"), "export {};\n");
  const outfile = path.join(dir, "stats-db.mjs");
  await build({
    entryPoints: [path.join(root, "src/lib/cricket/stats-db.ts")],
    outfile,
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node20",
    alias: { "server-only": path.join(dir, "server-only.ts") },
    logLevel: "warning",
  });
  return import(pathToFileURL(outfile).href);
}

function canonical(value) {
  return JSON.stringify(value, (_key, item) => {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      return Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)));
    }
    return item;
  });
}

let failures = 0;
function compare(label, expected, actual) {
  const a = canonical(expected);
  const b = canonical(actual);
  if (a === b) {
    console.log(`PASS  ${label}  (${a.length} bytes)`);
  } else {
    failures += 1;
    console.log(`FAIL  ${label}`);
    for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
      if (a[i] !== b[i]) {
        console.log(`  first difference at ${i}:`);
        console.log(`  node:   …${a.slice(Math.max(0, i - 60), i + 120)}`);
        console.log(`  worker: …${b.slice(Math.max(0, i - 60), i + 120)}`);
        break;
      }
    }
  }
}

async function getJson(url) {
  const response = await fetch(`${base}${url}`);
  const body = await response.json().catch(() => null);
  return { status: response.status, body };
}

const node = await loadNodeStats();

// Men's roster is the largest payload; women's roster exercises the other half
// of the index (and the generated-name lookup).
for (const gender of ["men", "women"]) {
  const { status, body } = await getJson(`/api/cricket/stats/roster?gender=${gender}`);
  compare(
    `roster ${gender}`,
    node.getStatsRoster(gender),
    status === 200 ? body : { status }
  );
}

// Spread across the index: first, middle, last, and both genders.
const playerCount = node.getStatsRoster("men").players.length + node.getStatsRoster("women").players.length;
for (const index of [0, 1, 100, 1000, 2759, playerCount - 1]) {
  const { status, body } = await getJson(`/api/cricket/stats/player?index=${index}`);
  compare(
    `player ${index}`,
    { player: node.getStatsPlayer(index) },
    status === 200 ? body : { status }
  );
}

// Head-to-head pairs, including one that cannot exist (pair null, still 200).
for (const [batter, bowler] of [
  [0, 1],
  [10, 20],
  [2758, 2759],
  [100, 101],
]) {
  const { status, body } = await getJson(`/api/cricket/stats/h2h?batter=${batter}&bowler=${bowler}`);
  compare(
    `h2h ${batter}|${bowler}`,
    node.getPlayerH2H(batter, bowler),
    status === 200 ? body : { status }
  );
}

// Team records.
for (const [a, b] of [
  ["India", "Australia"],
  ["England", "South Africa"],
  ["India Women", "Australia Women"],
]) {
  const { status, body } = await getJson(
    `/api/cricket/stats/team-h2h?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`
  );
  compare(`team-h2h ${a} v ${b}`, node.getTeamH2H(a, b), status === 200 ? body : { status });
}

// Validation contract.
const bad = [
  ["/api/cricket/stats/player?index=abc", 400],
  ["/api/cricket/stats/player?index=999999", 404],
  ["/api/cricket/stats/h2h?batter=1&bowler=1", 400],
  ["/api/cricket/stats/team-h2h?a=India&b=India", 400],
  ["/api/cricket/stats/team-h2h?a=Nowhere&b=India", 400],
];
for (const [url, expected] of bad) {
  const { status } = await getJson(url);
  if (status === expected) console.log(`PASS  ${url} → ${status}`);
  else {
    failures += 1;
    console.log(`FAIL  ${url} → ${status}, expected ${expected}`);
  }
}

console.log(failures === 0 ? "\nALL PARITY CHECKS PASSED" : `\n${failures} PARITY CHECK(S) FAILED`);
process.exitCode = failures === 0 ? 0 : 1;
