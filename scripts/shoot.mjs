// ---------------------------------------------------------------------------
// Deterministic screenshots for the UI parity check.
//
//   node scripts/shoot.mjs <origin> <outDir> [paths...]
//
// Uses the installed Chrome (no bundled browser). Waits for network idle, then
// for the boot splash's CSS timer, disables animations for a stable frame, and
// captures desktop + mobile. Console errors are printed so a blank page explains
// itself instead of silently producing a 5 KB PNG.
// ---------------------------------------------------------------------------
import puppeteer from "puppeteer-core";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const origin = process.argv[2];
const outDir = process.argv[3];

// Routes live here rather than on the command line: Git Bash rewrites a bare
// "/movies" argument into a Windows path before Node ever sees it.
const DEFAULT_PATHS = [
  "/",
  "/movies",
  "/tv-shows",
  "/anime",
  "/browse",
  "/search?q=matrix",
  "/movie/603",
  "/tv/1399",
  "/anime/1",
  "/watch/movie/603",
  "/watch/cricket",
  "/watch/f1",
  "/ott",
  "/ott/8",
  "/cricket",
  "/f1",
  "/games",
  "/trailers",
  "/my-list",
  "/settings",
  "/notifications",
  "/calendar",
  "/whats-new",
  "/faq",
];

const only = process.argv[4];
const paths = only
  ? DEFAULT_PATHS.filter((route) => route.includes(only))
  : DEFAULT_PATHS;

if (!origin || !outDir) {
  console.error("usage: node scripts/shoot.mjs <origin> <outDir> [route-substring]");
  process.exit(1);
}
await mkdir(outDir, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: "new",
  args: ["--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1"],
});

const viewports = [
  { name: "desktop", width: 1440, height: 900, deviceScaleFactor: 1 },
  { name: "mobile", width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
];

for (const viewport of viewports) {
  const page = await browser.newPage();
  await page.setViewport(viewport);
  const errors = [];
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));

  for (const route of paths) {
    const url = `${origin}${route}`;
    errors.length = 0;
    try {
      await page.goto(url, { waitUntil: "networkidle2", timeout: 45000 });
    } catch {
      // A page whose data requests keep the connection open still deserves a shot.
    }
    // Let the boot splash finish (CSS timer is 1440 ms) and settle layout.
    await new Promise((resolve) => setTimeout(resolve, 2200));
    await page.evaluate(() => {
      const style = document.createElement("style");
      style.textContent = "*,*::before,*::after{animation-play-state:paused!important}";
      document.head.appendChild(style);
    });
    const name = route === "/" ? "home" : route.replace(/[/?=&]+/g, "-").replace(/^-|-$/g, "");
    const file = path.join(outDir, `${name}-${viewport.name}.png`);
    await page.screenshot({ path: file, fullPage: false });
    const title = await page.title();
    const bodyText = await page.evaluate(() => document.body.innerText.trim().slice(0, 60));
    console.log(
      `${path.basename(file)}  title="${title}"  text="${bodyText.replace(/\n/g, " ")}"`
    );
    if (errors.length) console.log(`  console: ${errors.slice(0, 3).join(" | ")}`);
  }
  await page.close();
}

await browser.close();
console.log("done");
