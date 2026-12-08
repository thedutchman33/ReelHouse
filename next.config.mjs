import { hostname, networkInterfaces } from "node:os";

/**
 * Origins allowed to request Next.js dev-only resources (`/_next/*`, `/__nextjs*`).
 *
 * `next dev` allowlists `localhost` only and answers 403 to every other origin —
 * including the `Network: http://<lan-ip>:3000` URL it prints itself, which is
 * the only address a phone on the same Wi-Fi can use. The failure is silent and
 * very misleading: the HTML and CSS still stream, so the page looks completely
 * correct, but every client chunk 403s, React never hydrates, and every
 * onClick/onSubmit control is dead while plain <a href> links keep working.
 * (Next's own check: server/lib/router-utils/block-cross-site-dev.js.)
 *
 * Only this machine's own addresses are listed — loopback literals, the
 * addresses its network interfaces actually answer on, and its hostname — so
 * on-device testing works without opening the dev server to arbitrary hosts.
 * Development only: production builds never consult this.
 */
function selfOrigins() {
  const hosts = new Set(["127.0.0.1", "::1", "[::1]", hostname(), `${hostname()}.local`]);
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.internal) continue;
      // Interface addresses can carry a zone id (fe80::1%eth0); Origin never does.
      const host = address.address.split("%")[0];
      hosts.add(host);
      if (address.family === "IPv6") hosts.add(`[${host}]`);
    }
  }
  return [...hosts].filter(Boolean);
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: selfOrigins(),
  experimental: {
    // Client router cache (the thing that makes an SPA feel instant). Next's
    // default for dynamic routes is 0 seconds: every back/forward, every
    // revisit to /watch/[type]/[id], /search, /my-list, /trailers or any other
    // per-request route re-fetched its RSC payload from the server, so the
    // browser sat on the old page until the response landed.
    //
    // 30s is safe for this app because every one of those routes is keyed by
    // its full URL (?q=, ?s=/?e=/?t=) and re-reads anything genuinely live on
    // the client: playback progress comes from localStorage, the server render
    // only resolves the starting plan. `static` is already 300s by default;
    // pinned here so both halves of the policy are explicit.
    staleTimes: { dynamic: 30, static: 300 },
  },
  // Poster/backdrop art is loaded as plain <img> in V1 so the app renders
  // with zero server-side image fetching (works fully offline with mock data).
  // When you move to live TMDB + an image CDN, switch <PosterImage> to
  // next/image and add the remotePatterns below.
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "image.tmdb.org" },
      { protocol: "https", hostname: "img.youtube.com" },
    ],
  },
  // The generated ball-by-ball index is read with fs rather than imported, so
  // the serverless trace has to be told to include it with the stats routes.
  outputFileTracingIncludes: {
    "/api/cricket/stats/*": [
      "./src/lib/cricket/generated/cricket-stats.json",
      "./src/lib/cricket/generated/player-names.json",
    ],
  },
  // /login remains the stable sign-in URL; its page opens the account dialog on
  // the home page instead of rendering a second, differently styled form.
  async redirects() {
    return [
      // The OTT directory now lives at /ott. Keep old /providers links and
      // bookmarks working; Next preserves query strings across redirects.
      {
        source: "/providers",
        destination: "/ott",
        permanent: true,
      },
      {
        source: "/providers/:id",
        destination: "/ott/:id",
        permanent: true,
      },
      {
        source: "/login",
        destination: "/?auth=login",
        permanent: false,
      },
    ];
  },
  // Security response headers, applied to every route (Phase 4 / M5–M6). All
  // are additive and app-safe. HSTS omits `preload` on purpose — `preload` is a
  // standing commitment to the browser preload list that should be an explicit
  // deployment decision, not a framework default. The Content-Security-Policy is
  // shipped REPORT-ONLY (M6): see the note inside headers() and PROGRESS.md → M6.
  async headers() {
    const isDev = process.env.NODE_ENV !== "production";
    // Content-Security-Policy — shipped as REPORT-ONLY (M6). It never blocks;
    // the browser reports violations to the console so the policy can be
    // validated in a real browser before it is enforced. To ENFORCE: rename the
    // header key below to "Content-Security-Policy" (a one-line change) after
    // confirming a clean console on every page. 'unsafe-eval' is dev-only (React
    // uses eval for its dev error overlay; it is not needed in production). No
    // external scripts or fonts are used; the browser only reaches TMDB/YouTube
    // images (img-src), Supabase and the GitHub release API (connect-src), and
    // the catalog/F1 player hosts listed in frame-src. A stricter nonce-based
    // alternative is documented in docs/deployment.md.
    // Every host the app is allowed to frame. Catalog providers are the ones
    // configured in the environment today; the F1 list mirrors
    // src/config/f1-servers.ts (live and known-unavailable entries alike, so
    // enabling one later needs no second CSP edit). Keep this list in sync when
    // a provider is added.
    const frameSources = [
      "'self'",
      // Catalog providers.
      "https://embed.vidrift.net",
      "https://rozgarlelo.modiplay.xyz",
      "https://streams.iqsmartgames.com",
      "https://vidbolt.xyz",
      "https://vidcore.org",
      "https://vidfast.vc",
      "https://vidlink.pro",
      "https://vidly.pro",
      "https://vidnest.fun",
      "https://vidout.pages.dev",
      "https://vidreal.cc",
      "https://vidrock.net",
      "https://vidsrc.sh",
      "https://vidy.st",
      // Formula 1 servers.
      "https://thedaddy.li",
      "https://westreamf1.st",
      "https://westreamf1.com",
      "https://flyembed.sbs",
      "https://www.flyembed.sbs",
      // Legacy FlyEmbed hosts — the resolver still accepts the brand's older
      // domains so a feed that briefly points back at one keeps working.
      "https://flyembed.cfd",
      "https://www.flyembed.cfd",
      "https://embdlol.st",
      "https://embexex.cfd",
      "https://taifood-blog.asia",
      "https://ch.nexa.st",
      "https://streamfree.top",
      "https://embed.st",
      "https://videocdn-4726.website",
      "https://hakunamatata5.org",
      "https://junkieembeds.pages.dev",
      "https://pushembdz.store",
      "https://strmfree.st",
      "https://cdnlivetv.tv",
      "https://xemzi.s.gy",
      "https://alpha.flive.dpdns.org",
      "https://beta.flive.dpdns.org",
      "https://dlstreams.top",
      "https://embedsports.top",
      // Cricket servers. The watch page frames the same-origin sanitizer
      // (/api/cricket/embed), which is covered by 'self'; these entries keep a
      // direct frame working if the proxy is ever bypassed.
      "https://newball.pages.dev",
      "https://dekhobhai.pages.dev",
    ].join(" ");
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://image.tmdb.org https://img.youtube.com https://i.ytimg.com https://*.ytimg.com https://yt3.googleusercontent.com https://lh3.googleusercontent.com https://*.googleusercontent.com https://media.moctale.in https://images.icc-cricket.com https://www.bcci.tv https://raw.githubusercontent.com https://archive.org https://*.archive.org https://*.anilist.co",
      "font-src 'self'",
      // api.github.com: the Revibe download dialog reads the latest release
      // directly in the browser (src/components/revibe/releases.ts).
      "connect-src 'self' blob: https://*.supabase.co wss://*.supabase.co https://api.github.com",
      "media-src 'self' blob:",
      `frame-src ${frameSources}`,
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
      "upgrade-insecure-requests",
    ].join("; ");
    const securityHeaders = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "X-DNS-Prefetch-Control", value: "on" },
      {
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains",
      },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=(), browsing-topics=()",
      },
      { key: "Content-Security-Policy-Report-Only", value: csp },
    ];
    // public/ files are served with `Cache-Control: public, max-age=0,
    // must-revalidate`, so the logo, the favicon and every provider wordmark
    // were re-validated on each navigation. They are hand-versioned brand
    // assets: cache them for a day and let the CDN serve stale for a week while
    // revalidating, so a new export still lands without a hard refresh.
    const brandAssetCache = {
      key: "Cache-Control",
      value: "public, max-age=86400, stale-while-revalidate=604800",
    };
    const brandAssetRules = [
      "/logo.png",
      "/logo-cricket.png",
      "/logo-games.png",
      "/favicon.png",
      "/favicon-32.png",
      "/favicon-180.png",
      "/favicon.ico",
      "/icon-192.png",
      "/icon-512.png",
    ].map((source) => ({ source, headers: [brandAssetCache] }));
    return [
      { source: "/:path*", headers: securityHeaders },
      ...brandAssetRules,
      { source: "/provider-logos/:path*", headers: [brandAssetCache] },
      { source: "/f1/brand/:path*", headers: [brandAssetCache] },
      { source: "/cricket/brand/:path*", headers: [brandAssetCache] },
      { source: "/cricket/flags/:path*", headers: [brandAssetCache] },
      { source: "/cricket/boards/:path*", headers: [brandAssetCache] },
      {
        // /api/cricket/embed returns a third-party player document inside a
        // sandbox. The app's policy would flag its CDN scripts and stream
        // hosts on every frame in report-only mode, for violations that can
        // never be fixed app-side, so this path gets a permissive report-only
        // policy of its own (last matching key wins). The route itself also
        // sends the ENFORCED `sandbox allow-scripts` policy.
        source: "/api/cricket/embed",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Referrer-Policy", value: "no-referrer" },
          {
            key: "Content-Security-Policy-Report-Only",
            value:
              "default-src * data: blob: 'unsafe-inline' 'unsafe-eval'; frame-ancestors 'self'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
