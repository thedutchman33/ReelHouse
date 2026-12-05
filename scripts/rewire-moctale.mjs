// One-shot codemod: point the two Moctale server modules at the transport seam
// and drop the inline child_process helpers. Idempotent — running it twice is a
// no-op because the markers it removes are gone.
import { readFileSync, writeFileSync } from "node:fs";

function edit(file, transforms) {
  let source = readFileSync(file, "utf8");
  const before = source;
  for (const [pattern, replacement] of transforms) {
    source = source.replace(pattern, replacement);
  }
  if (source !== before) writeFileSync(file, source);
  console.log(`${file}: ${source === before ? "unchanged" : "rewritten"}`);
}

// --- Moctale snapshot loader ------------------------------------------------
edit("src/lib/moctale-server.ts", [
  [
    /import \{ execFile \} from "node:child_process";\r?\nimport \{ promisify \} from "node:util";\r?\n/,
    "",
  ],
  [
    /import type \{ Media \} from "@\/types";/,
    'import type { Media } from "@/types";\nimport {\n  HTML_ACCEPT,\n  fetchJsonWithCookie,\n  fetchPlainText,\n  fetchPublicHtml,\n} from "./moctale-transport";',
  ],
  [/const execFileAsync = promisify\(execFile\);\r?\n\r?\n/, ""],
  [/const USER_AGENT =\r?\n[\s\S]*?const CACHE_TTL_MS/, "const CACHE_TTL_MS"],
  // Everything from the inline transport through the JSON helper.
  [
    /function looksLikeMoctalePage\(html: string\): boolean \{[\s\S]*?\n\}\r?\n\r?\n\/\*\*\r?\n \* The three most-liked reviews/,
    "/**\n * The three most-liked reviews",
  ],
  [/fetchMoctaleHtml\(url\)/g, "fetchPublicHtml(url, HTML_ACCEPT)"],
  [/fetchMoctaleJson\(endpoint, cookie, url\)/g, "fetchJsonWithCookie(endpoint, cookie, url)"],
  [
    /\(await fetchTextWithNode\(SITEMAP_URL, "application\/xml,text\/xml,\*\/\*"\)\) \?\?\r?\n      \(await fetchTextWithCurl\(SITEMAP_URL\)\) \?\?\r?\n      ""/,
    '(await fetchPlainText(SITEMAP_URL, "application/xml,text/xml,*/*")) ?? ""',
  ],
]);

// --- Moctale trailers feed --------------------------------------------------
edit("src/lib/moctale-trailers-server.ts", [
  [
    /import \{ execFile \} from "node:child_process";\r?\nimport \{ promisify \} from "node:util";\r?\n/,
    "",
  ],
  [
    /import \{\r?\n  extractMoctaleSpacesPayload,/,
    'import { fetchHtmlWithCookie } from "./moctale-transport";\nimport {\n  extractMoctaleSpacesPayload,',
  ],
  [/const execFileAsync = promisify\(execFile\);\r?\n\r?\n/, ""],
  [
    /const USER_AGENT =\r?\n[\s\S]*?const SPACES_URL/,
    "const SPACES_URL",
  ],
  [
    /async function fetchSpacesHtml\(page: number\): Promise<string \| null> \{[\s\S]*?\n\}\r?\n/,
    `async function fetchSpacesHtml(page: number): Promise<string | null> {
  const cookie = process.env.MOCTALE_COOKIE?.trim();
  if (!cookie) return null;
  // The Worker build swaps the transport for a fetch-only implementation; in
  // Node this keeps the curl path that Moctale's edge requires.
  return fetchHtmlWithCookie(\`\${SPACES_URL}?page=\${page}&space_type=VIDEOS\`, cookie);
}
`,
  ],
]);

for (const file of ["src/lib/moctale-server.ts", "src/lib/moctale-trailers-server.ts"]) {
  const source = readFileSync(file, "utf8");
  if (/child_process|execFileAsync/.test(source)) {
    console.error(`FAIL: ${file} still references child_process`);
    process.exitCode = 1;
  }
}
