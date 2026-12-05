// `next/font/google` and `next/font/local` load and self-host font files at build
// time. The fonts themselves are unchanged — the SPA links the same families
// from web/index.html and declares the same CSS variables (--font-inter,
// --font-bebas, --font-f1, --font-cricket). These stubs keep the import site
// working for any component that calls them.
export function Inter(_options?: unknown) {
  return { className: "", variable: "font-inter", style: {} };
}

export function Bebas_Neue(_options?: unknown) {
  return { className: "", variable: "font-bebas", style: {} };
}

export default function localFont(_options?: unknown) {
  return { className: "", variable: "", style: {} };
}
