"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from "./config";

// ---------------------------------------------------------------------------
// Browser Supabase client (singleton), loaded on demand.
//
// The SDK is ~61 KB gzipped. It used to be a static import on every page, so
// anonymous visitors paid for it before the catalogue could paint. Nothing here
// touches the SDK until a session actually needs restoring or a dialog opens;
// `hasAuthCookie` lets callers skip the load entirely when there is no session.
//
// Only ever holds the public anon key — every table is guarded by row-level
// security, so this cannot read another user's rows.
// ---------------------------------------------------------------------------

let cached: SupabaseClient | null = null;
let pending: Promise<SupabaseClient | null> | null = null;

/**
 * True when the browser holds a Supabase session cookie.
 *
 * @supabase/ssr stores the session as `sb-<project-ref>-auth-token` (split into
 * `.0`, `.1`, … chunks when large), so the prefix/suffix test covers both the
 * whole-cookie and chunked forms.
 */
export function hasAuthCookie(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((entry) => {
    const name = entry.trim().split("=")[0] ?? "";
    return name.startsWith("sb-") && name.includes("-auth-token");
  });
}

/**
 * Resolve the browser client, downloading the SDK chunk the first time it is
 * needed. Returns null when Supabase is not configured (or the chunk cannot be
 * loaded), which callers already treat as "accounts disabled".
 */
export function getBrowserSupabase(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured()) return Promise.resolve(null);
  if (cached) return Promise.resolve(cached);
  if (!pending) {
    pending = import("@supabase/ssr")
      .then(({ createBrowserClient }) => {
        cached = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY);
        return cached;
      })
      .catch(() => {
        // A failed chunk load must not poison every later call.
        pending = null;
        return null;
      });
  }
  return pending;
}
