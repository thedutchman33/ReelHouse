import { defineConfig } from "vite";
import fs from "node:fs";
import path from "node:path";

// ---------------------------------------------------------------------------
// SPA build for Cloudflare Workers static assets.
//
// `web/` is a thin shell: routing, data fetching and the page compositions.
// Everything visual — all 152 components and the whole design system — is
// imported from the existing `src/` tree unchanged, so the markup and the CSS
// are byte-for-byte the ones the Next.js app renders.
// ---------------------------------------------------------------------------
const root = path.resolve(__dirname, "..");

/** Parse KEY=value pairs from a dotenv-style file; missing files are skipped. */
function readEnvFile(file: string): Record<string, string> {
  const values: Record<string, string> = {};
  if (!fs.existsSync(file)) return values;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    values[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
  }
  return values;
}

/**
 * Expose the NEXT_PUBLIC_* values the existing client modules read.
 *
 * They are inlined at build time, so the build environment has to carry them.
 * CI supplies them as env vars; a local production build gets them from
 * `.dev.vars` (git-ignored, same file `wrangler dev` reads) or `.env.local`.
 * Without this the SPA ships with an empty Supabase URL and key, and every
 * account screen reports "Accounts aren't enabled on this deployment".
 */
function publicEnvDefines() {
  const defines: Record<string, string> = {};
  const values = {
    ...readEnvFile(path.join(root, ".env.local")),
    ...readEnvFile(path.join(root, ".dev.vars")),
    ...process.env,
  };
  for (const [key, value] of Object.entries(values)) {
    if (!key.startsWith("NEXT_PUBLIC_")) continue;
    defines[`process.env.${key}`] = JSON.stringify(value ?? "");
  }
  return defines;
}

export default defineConfig({
  root: __dirname,
  // Serve the existing public/ tree (logo, favicons, provider wordmarks, the F1
  // and cricket brand art, flags, boards) exactly as the Next app does.
  publicDir: path.join(root, "public"),
  resolve: {
    alias: [
      { find: /^next\/link$/, replacement: path.join(__dirname, "src/shims/link.tsx") },
      { find: /^next\/navigation$/, replacement: path.join(__dirname, "src/shims/navigation.ts") },
      { find: /^next\/image$/, replacement: path.join(__dirname, "src/shims/image.tsx") },
      { find: /^next\/font\/google$/, replacement: path.join(__dirname, "src/shims/font.ts") },
      { find: /^next\/font\/local$/, replacement: path.join(__dirname, "src/shims/font.ts") },
      { find: /^next\/dynamic$/, replacement: path.join(__dirname, "src/shims/dynamic.tsx") },
      { find: /^next\/cache$/, replacement: path.join(__dirname, "src/shims/next-cache.ts") },
      { find: /^server-only$/, replacement: path.join(__dirname, "src/shims/empty.ts") },
      // Safety net: every Next subpath the components use is aliased above. If
      // one is ever missed, resolve it to an empty module instead of pulling the
      // Next.js server runtime (and node:stream) into the browser bundle.
      { find: /^next$/, replacement: path.join(__dirname, "src/shims/empty.ts") },
      { find: /^next\/.*$/, replacement: path.join(__dirname, "src/shims/empty.ts") },
      // The app's own import root.
      { find: /^@\//, replacement: path.join(root, "src") + "/" },
    ],
  },
  define: {
    ...publicEnvDefines(),
    __RH_DEPLOY_TARGET__: JSON.stringify("cloudflare-workers"),
  },
  esbuild: {
    jsx: "automatic",
    legalComments: "none",
  },
  build: {
    outDir: path.join(root, "web-dist"),
    emptyOutDir: true,
    target: "es2022",
    cssCodeSplit: true,
    sourcemap: false,
    chunkSizeWarningLimit: 300,
    rollupOptions: {
      output: {
        // Long-lived, content-hashed chunks: the Worker's asset layer serves them
        // with immutable caching, which is the cheapest possible repeat visit.
        entryFileNames: "assets/[name]-[hash].js",
        chunkFileNames: "assets/[name]-[hash].js",
        assetFileNames: "assets/[name]-[hash][extname]",
        manualChunks: {
          react: ["react", "react-dom"],
          supabase: ["@supabase/supabase-js", "@supabase/ssr"],
        },
      },
    },
  },
  server: {
    port: 5173,
    // Local dev talks to `wrangler dev` for /api/*, same as production.
    proxy: {
      "/api": { target: "http://127.0.0.1:8787", changeOrigin: true },
      "/auth": { target: "http://127.0.0.1:8787", changeOrigin: true },
    },
  },
});
