// ---------------------------------------------------------------------------
// Signed-in Supabase end-to-end check.
//
// Covers the parts that page rendering cannot: password login, the session
// refresh round trip, RLS isolation from the anon role, and a real watchlist
// ("My List") insert/read/delete for the signed-in user.
//
// Credentials are never stored here. Provide a dedicated test account:
//
//   E2E_SUPABASE_EMAIL=you+reelhouse-e2e@example.com \
//   E2E_SUPABASE_PASSWORD='...' npm run test:auth:e2e
//
// The script creates one watchlist row and removes it again. Without the two
// variables it exits 2 (skipped), so it cannot be mistaken for a pass.
// ---------------------------------------------------------------------------
import { existsSync, readFileSync } from "node:fs";

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const match = /^([A-Za-z0-9_]+)=(.*)$/.exec(line.trim());
    if (!match) continue;
    const [, key, raw] = match;
    const value = raw.replace(/^(['"])(.*)\1$/, "$2");
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvFile(".env.local");
loadEnvFile(".dev.vars");

const URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
const ANON = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
const EMAIL = (process.env.E2E_SUPABASE_EMAIL ?? "").trim();
const PASSWORD = process.env.E2E_SUPABASE_PASSWORD ?? "";

if (!URL || !ANON) {
  console.error("FAIL  Supabase URL/anon key are not configured in .env.local.");
  process.exit(1);
}
if (!EMAIL || !PASSWORD) {
  console.error(
    "SKIP  Set E2E_SUPABASE_EMAIL and E2E_SUPABASE_PASSWORD for a dedicated test account."
  );
  process.exit(2);
}

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}

async function api(path, { token, method = "GET", body, prefer } = {}) {
  const headers = { apikey: ANON, Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (prefer) headers.Prefer = prefer;
  const response = await fetch(`${URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON error body */
  }
  return { status: response.status, json, text };
}

const mediaId = `e2e-watchlist-${Date.now()}`;
let userId = null;
let accessToken = null;
let inserted = false;

try {
  // Wrong password must be rejected, not silently accepted.
  const bad = await api("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email: EMAIL, password: `${PASSWORD}-wrong` },
  });
  check("login rejects a wrong password", bad.status === 400, `HTTP ${bad.status}`);

  const login = await api("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email: EMAIL, password: PASSWORD },
  });
  accessToken = login.json?.access_token ?? null;
  userId = login.json?.user?.id ?? null;
  check("password login returns a session", login.status === 200 && Boolean(accessToken));
  check("login response carries the user id", Boolean(userId));

  const who = await api("/auth/v1/user", { token: accessToken });
  check("access token identifies the same user", who.status === 200 && who.json?.id === userId);

  const refresh = await api("/auth/v1/token?grant_type=refresh_token", {
    method: "POST",
    body: { refresh_token: login.json?.refresh_token },
  });
  const refreshed = refresh.json?.access_token ?? null;
  check("refresh token issues a new session", refresh.status === 200 && Boolean(refreshed));
  const refreshedWho = await api("/auth/v1/user", { token: refreshed });
  check("refreshed token is accepted", refreshedWho.status === 200 && refreshedWho.json?.id === userId);

  // RLS: the anon role must not read this user's rows, and must not write.
  const anonRead = await api("/rest/v1/watchlist?select=media_id&limit=5");
  check(
    "anon cannot read watchlist rows",
    [200, 401, 403].includes(anonRead.status) &&
      (anonRead.status !== 200 || (Array.isArray(anonRead.json) && anonRead.json.length === 0)),
    `HTTP ${anonRead.status}, ${Array.isArray(anonRead.json) ? anonRead.json.length : "?"} rows`
  );
  const anonWrite = await api("/rest/v1/watchlist", {
    method: "POST",
    body: { user_id: userId, media_id: mediaId, media_snapshot: {} },
    prefer: "return=minimal",
  });
  check("anon cannot insert a watchlist row", [401, 403].includes(anonWrite.status), `HTTP ${anonWrite.status}`);

  // My List: insert, read back, delete, and confirm the delete.
  const snapshot = { id: "movie-603", tmdbId: 603, type: "movie", title: "The Matrix" };
  const write = await api("/rest/v1/watchlist", {
    method: "POST",
    token: accessToken,
    body: { user_id: userId, media_id: mediaId, media_snapshot: snapshot },
    prefer: "return=representation",
  });
  inserted = write.status === 201 || write.status === 200;
  check("signed-in user can add to My List", inserted, `HTTP ${write.status}`);
  check(
    "My List stores the snapshot and owner",
    Array.isArray(write.json) &&
      write.json[0]?.media_id === mediaId &&
      write.json[0]?.user_id === userId &&
      write.json[0]?.media_snapshot?.title === "The Matrix",
    Array.isArray(write.json) ? `row ${write.json[0]?.media_id ?? "?"}` : "no row"
  );

  const mine = await api(
    `/rest/v1/watchlist?select=media_id,user_id,media_snapshot&media_id=eq.${encodeURIComponent(mediaId)}`,
    { token: refreshed ?? accessToken }
  );
  check(
    "My List reads back only this user's row",
    mine.status === 200 &&
      Array.isArray(mine.json) &&
      mine.json.length === 1 &&
      mine.json[0].user_id === userId,
    `HTTP ${mine.status}`
  );

  const remove = await api(
    `/rest/v1/watchlist?user_id=eq.${encodeURIComponent(userId)}&media_id=eq.${encodeURIComponent(mediaId)}`,
    { method: "DELETE", token: accessToken, prefer: "return=minimal" }
  );
  inserted = false;
  check("My List row can be removed", remove.status === 204 || remove.status === 200, `HTTP ${remove.status}`);

  const gone = await api(
    `/rest/v1/watchlist?select=media_id&media_id=eq.${encodeURIComponent(mediaId)}`,
    { token: accessToken }
  );
  check(
    "removed row no longer exists",
    gone.status === 200 && Array.isArray(gone.json) && gone.json.length === 0
  );
} catch (error) {
  check("request completed", false, error instanceof Error ? error.message : String(error));
} finally {
  if (inserted && accessToken && userId) {
    await api(
      `/rest/v1/watchlist?user_id=eq.${encodeURIComponent(userId)}&media_id=eq.${encodeURIComponent(mediaId)}`,
      { method: "DELETE", token: accessToken, prefer: "return=minimal" }
    ).catch(() => {});
  }
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) process.exitCode = 1;
