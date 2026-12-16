import { defineConfig, type Plugin } from "vite";
import fs from "node:fs";
import path from "node:path";
import { headersFile } from "../worker/lib/headers";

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

/**
 * Write web-dist/_headers after the bundle lands.
 *
 * The Worker's static-asset layer reads this file; Cloudflare never applies it
 * to Worker-generated responses, so /api/* and /auth/* get the same policy from
 * worker/lib/headers.ts directly. Both paths share that one module.
 */
function staticHeadersPlugin(): Plugin {
  return {
    name: "reelhouse-static-headers",
    apply: "build",
    closeBundle() {
      const outDir = path.join(root, "web-dist");
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, "_headers"), headersFile(), "utf8");

      // Preload the two UI faces. They are hashed, so the links can only be
      // written once the bundle exists. A phone pays for the font swap on the
      // first paint otherwise; the preload puts the request beside the CSS
      // instead of behind it. Desktop rendering is unchanged.
      //
      // Also modulepreload the shared browse route chunk, which serves the
      // three primary catalog tabs (/movies, /tv-shows, /anime). Other routes
      // are warmed on hover/focus and during idle, so they are not forced onto
      // every deep link's critical path.
      const htmlPath = path.join(outDir, "index.html");
      if (!fs.existsSync(htmlPath)) return;
      const assetsDir = path.join(outDir, "assets");
      if (!fs.existsSync(assetsDir)) return;
      const files = fs.readdirSync(assetsDir);
      const faces = files.filter((file) =>
        /^(Inter-latin|BebasNeue-latin)-.+\.woff2$/.test(file)
      );
      const routeChunks = files
        .filter((file) => {
          if (!file.endsWith(".js")) return false;
          // Match only browse-<hash>, not shared chunks with similar prefixes.
          const base = file.slice(0, file.lastIndexOf("-"));
          return base === "browse";
        })
        .sort();
      const tags: string[] = [
        ...faces.map(
          (file) =>
            `    <link rel="preload" href="/assets/${file}" as="font" type="font/woff2" crossorigin />`
        ),
        ...routeChunks.map(
          (file) =>
            `    <link rel="modulepreload" crossorigin href="/assets/${file}" />`
        ),
      ];
      if (!tags.length) return;
      const html = fs.readFileSync(htmlPath, "utf8");
      const missing = tags.filter((tag) => !html.includes(tag));
      if (missing.length) {
        fs.writeFileSync(
          htmlPath,
          html.replace("</head>", `${missing.join("\n")}\n  </head>`),
          "utf8"
        );
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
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
    __RH_PROD__: JSON.stringify(mode === "production"),
  },
  esbuild: {
    jsx: "automatic",
    legalComments: "none",
  },
  plugins: [staticHeadersPlugin()],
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
        // React stays in one long-lived chunk. Supabase is deliberately NOT
        // grouped here: a named manual chunk that also catches react-dom gets
        // modulepreloaded by the entry, which put the whole SDK back on the
        // critical path. Left to Rollup, the dynamic import in
        // src/lib/supabase/client.ts becomes its own on-demand chunk.
        manualChunks: {
          react: ["react", "react-dom"],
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
}));
