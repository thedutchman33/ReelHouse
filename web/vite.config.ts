import { defineConfig } from "vite";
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

/** Expose the NEXT_PUBLIC_* values the existing client modules read. */
function publicEnvDefines() {
  const defines: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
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
