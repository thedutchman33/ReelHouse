// ---------------------------------------------------------------------------
// Split the generated cricket index into edge-friendly static assets.
//
// The single 19.4 MB JSON file cannot be loaded by a Worker: it would blow the
// 128 MB isolate budget on parse alone and add tens of milliseconds of CPU to
// every request. This script writes:
//
//   public/cricket-data/meta.json            small manifest (counts, shard maths)
//   public/cricket-data/roster-men.json      mapped roster + teams for one gender
//   public/cricket-data/roster-women.json
//   public/cricket-data/teams-men.json       teams only (team head-to-head)
//   public/cricket-data/teams-women.json
//   public/cricket-data/player/<index>.json  { p: rawPlayer, n: preferredName }
//   public/cricket-data/pairs/<shard>.json   batter|bowler rows
//   public/cricket-data/matches/<shard>.json match rows, keyed by global index
//   public/cricket-data/records.json         team-pair records
//
// The per-player payloads stay RAW and are mapped at request time by
// src/lib/cricket/stats-core.ts — the same module the Next.js app uses — so the
// two runtimes cannot drift.
// ---------------------------------------------------------------------------
import { build } from "esbuild";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "public", "cricket-data");
const TMP = path.join(root, ".tmp", "stats-core.mjs");

/** Must match worker/lib/cricket-store.ts exactly. */
const PAIR_SHARDS = 128;
const MATCH_SHARDS = 32;

function shardOf(key, shards) {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % shards;
}

async function loadCore() {
  await mkdir(path.dirname(TMP), { recursive: true });
  await build({
    entryPoints: [path.join(root, "src/lib/cricket/stats-core.ts")],
    outfile: TMP,
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node20",
    logLevel: "warning",
  });
  return import(pathToFileURL(TMP).href);
}

async function main() {
  const core = await loadCore();
  const index = JSON.parse(
    readFileSync(
      path.join(root, "src/lib/cricket/generated/cricket-stats.json"),
      "utf8"
    )
  );
  let names = {};
  try {
    names = JSON.parse(
      readFileSync(
        path.join(root, "src/lib/cricket/generated/player-names.json"),
        "utf8"
      )
    );
  } catch {
    names = {};
  }

  await rm(OUT, { recursive: true, force: true });
  await mkdir(path.join(OUT, "player"), { recursive: true });
  await mkdir(path.join(OUT, "pairs"), { recursive: true });
  await mkdir(path.join(OUT, "matches"), { recursive: true });

  const preferred = (id) => names[id] ?? null;

  // --- rosters (mapped, self-contained) ------------------------------------
  for (const gender of ["men", "women"]) {
    const roster = core.buildRoster(index, gender, preferred);
    await writeFile(
      path.join(OUT, `roster-${gender}.json`),
      JSON.stringify(roster)
    );
    await writeFile(
      path.join(OUT, `teams-${gender}.json`),
      JSON.stringify(roster.teams)
    );
    console.log(`roster-${gender}: ${roster.players.length} players, ${roster.teams.length} teams`);
  }

  // --- one file per player (raw + preferred name) --------------------------
  for (let i = 0; i < index.players.length; i += 1) {
    const player = index.players[i];
    await writeFile(
      path.join(OUT, "player", `${i}.json`),
      JSON.stringify({ p: player, n: preferred(player.id) })
    );
  }
  console.log(`player: ${index.players.length} files`);

  // --- batter/bowler pairs, sharded ---------------------------------------
  const pairShards = Array.from({ length: PAIR_SHARDS }, () => ({}));
  for (const [key, row] of Object.entries(index.pairs)) {
    pairShards[shardOf(key, PAIR_SHARDS)][key] = row;
  }
  await Promise.all(
    pairShards.map((bucket, shard) =>
      writeFile(path.join(OUT, "pairs", `${shard}.json`), JSON.stringify(bucket))
    )
  );

  // --- matches, sharded by global index -----------------------------------
  const matchShards = Array.from({ length: MATCH_SHARDS }, () => ({}));
  index.matches.forEach((row, matchIndex) => {
    matchShards[matchIndex % MATCH_SHARDS][matchIndex] = row;
  });
  await Promise.all(
    matchShards.map((bucket, shard) =>
      writeFile(path.join(OUT, "matches", `${shard}.json`), JSON.stringify(bucket))
    )
  );

  await writeFile(
    path.join(OUT, "records.json"),
    JSON.stringify(index.records)
  );

  await writeFile(
    path.join(OUT, "meta.json"),
    JSON.stringify({
      generatedAt: index.generatedAt,
      maxDate: index.maxDate,
      cutoff: index.cutoff,
      players: index.players.length,
      matches: index.matches.length,
      pairs: Object.keys(index.pairs).length,
      pairShards: PAIR_SHARDS,
      matchShards: MATCH_SHARDS,
    })
  );

  console.log(`pairs: ${Object.keys(index.pairs).length} rows in ${PAIR_SHARDS} shards`);
  console.log(`matches: ${index.matches.length} rows in ${MATCH_SHARDS} shards`);
  console.log(`-> ${path.relative(root, OUT)}`);
}

await main();
