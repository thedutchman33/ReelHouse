// Next.js uses `import "server-only"` as a compile-time marker that fails the
// build if the module graph reaches a Client Component. A Cloudflare Worker is
// always server-side, so the marker has no meaning here — this stub exists so
// the shared data modules can be bundled unchanged.
export {};
