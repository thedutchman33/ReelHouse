"use client";

import { useEffect } from "react";
import { getBrowserSupabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { useAuth } from "./AuthProvider";
import { syncOnSignIn, syncOnSignOut } from "@/lib/library";

// Bridges Supabase auth state to the library store. Renders nothing. Mounted
// once in the root layout. No-op when Supabase is unconfigured, so the app runs
// exactly like Phase 1.
export default function LibrarySync() {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  // Keyed on the session user: anonymous visitors never load the Supabase SDK,
  // and a first sign-in (no subscription existed at mount) still syncs.
  useEffect(() => {
    if (!isSupabaseConfigured() || !userId) return;

    void syncOnSignIn(userId);

    let active = true;
    let unsubscribe: (() => void) | null = null;
    void (async () => {
      const supabase = await getBrowserSupabase();
      if (!supabase || !active) return;
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!session?.user) syncOnSignOut();
      });
      unsubscribe = () => subscription.unsubscribe();
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [userId]);

  return null;
}
