// ---------------------------------------------------------------------------
// Worker bundler.
//
// The API Worker reuses the app's existing data modules (`src/lib/tmdb.ts`,
// `src/lib/anilist.ts`, `src/lib/f1.ts`, …) so response shapes stay identical
// to the Next.js app. Those modules are framework-free apart from a few
// Next-only imports, which are aliased to stubs here:
//
//   server-only   -> no-op (a Next compiler marker; a Worker is always server)
//   next/cache    -> tiny in-memory unstable_cache shim
//
// The output is a single ESM file that `wrangler.jsonc` points at. Bundling
// explicitly (rather than letting Wrangler bundle the TypeScript entry) is what
// makes the aliases and the `@/*` path mapping deterministic across Wrangler
// versions.
// ---------------------------------------------------------------------------
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const watch = process.argv.includes("--watch");

/** @type {import("esbuild").BuildOptions} */
const options = {
  entryPoints: [path.join(root, "worker/index.ts")],
  outfile: path.join(root, "worker-dist/index.js"),
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  // Workers expose `fetch`, `Request`, `Response`, `crypto`, `caches`, `URL`.
  // `mainFields` prefers the browser/module builds of the Supabase SDK, which
  // are the ones that run without Node built-ins.
  mainFields: ["module", "browser", "main"],
  conditions: ["worker", "browser", "import", "default"],
  define: {
    "process.env.NODE_ENV": '"production"',
  },
  // Some dependencies still reference CommonJS module globals. Workers ESM has
  // no filesystem, so these are inert placeholders rather than real paths.
  banner: {
    js: 'const __dirname = "/"; const __filename = "/index.js";',
  },
  alias: {
    "server-only": path.join(root, "worker/shims/server-only.ts"),
    "next/cache": path.join(root, "worker/shims/next-cache.ts"),
    // Without these two aliases the handlers import the real Next.js server
    // runtime: NextResponse happens to still work, but `cookies()` resolves to
    // Next's async-store stub and throws "called outside a request scope".
    "next/server": path.join(root, "worker/shims/next-server.ts"),
    "next/headers": path.join(root, "worker/shims/next-headers.ts"),
  },
  // esbuild aliases are exact specifiers, so the app's `@/…` root needs a
  // resolver. This maps `@/lib/tmdb` to `<root>/src/lib/tmdb` with normal
  // extension/index resolution.
  plugins: [
    {
      name: "app-root-alias",
      setup(build) {
        // The Moctale server modules import their transport relatively, so the
        // swap has to match that specifier too, not just the aliased form.
        build.onResolve({ filter: /(^@\/lib\/moctale-transport$|\/moctale-transport$)/ }, () => ({
          path: path.join(root, "worker/lib/moctale-transport.ts"),
        }));

        build.onResolve({ filter: /^@\// }, async (args) => {
          // The Moctale transport is the one module that must differ by runtime:
          // Node keeps its curl fallback, Workers uses fetch only.
          if (args.path === "@/lib/moctale-transport") {
            return { path: path.join(root, "worker/lib/moctale-transport.ts") };
          }
          const target = path.join(root, "src", args.path.slice(2));
          return build.resolve(target, {
            kind: args.kind,
            resolveDir: path.dirname(target),
          });
        });
      },
    },
  ],
  // Built-ins provided by the Workers runtime through `nodejs_compat` stay as
  // imports and are resolved by workerd. Everything else Node-specific is left
  // unbundlable on purpose: if a Node-only module is ever pulled in by mistake
  // (child_process, node:fs) the build fails loudly here instead of shipping a
  // bundle that throws at runtime.
  external: ["node:async_hooks"],
  logLevel: "info",
  sourcemap: true,
  minify: !watch,
};

if (watch) {
  const { context } = await import("esbuild");
  const ctx = await context(options);
  await ctx.watch();
  console.log("[build-worker] watching…");
} else {
  await build(options);
  console.log("[build-worker] wrote worker-dist/index.js");
}
