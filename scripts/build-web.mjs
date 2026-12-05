// Build the SPA with the public runtime configuration inlined.
//
// Next.js inlined NEXT_PUBLIC_* at build time; the Vite build has to do the
// same or the browser Supabase client would start with empty credentials. This
// wrapper loads the local env files first (CI/Cloudflare variables already in
// process.env take precedence) and then runs Vite programmatically.
import { loadEnv, root } from "./load-env.mjs";
import { build } from "vite";
import path from "node:path";

const loaded = loadEnv();
console.log(`[build-web] env files: ${loaded.length ? loaded.join(", ") : "none (using process.env)"}`);

for (const key of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"]) {
  console.log(`[build-web] ${key}: ${process.env[key] ? "set" : "MISSING"}`);
}

await build({ configFile: path.join(root, "web/vite.config.ts") });
console.log("[build-web] wrote web-dist");
