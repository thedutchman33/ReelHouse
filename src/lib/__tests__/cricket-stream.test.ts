import { describe, expect, it } from "vitest";
import {
  buildCricketEmbedDocument,
  cricketChannelStreamConfig,
  cricketIframeListTarget,
  extractCricketChannelSource,
  extractCricketIframeListSource,
  extractCricketStreamConfig,
  extractWillowListSource,
  firstAllowedFrameUrl,
  renderCricketFramePage,
  renderCricketPlayerPage,
  willowStreamConfig,
} from "@/lib/cricket-stream";

// ---------------------------------------------------------------------------
// The player document is what makes ClearKey cricket streams playable: a
// sandboxed proxy is a unique origin, and EME is refused there. These tests pin
// the extraction contract and the fact that no third-party JavaScript survives.
// ---------------------------------------------------------------------------

const ALLOWED = new Set([
  "https://newball.pages.dev",
  "https://dekhobhai.pages.dev",
]);

const KEY_ID = "68318f7c97c55ba6ab8d0398a88fed3e";
const KEY = "d312fb3325b4eb9462b4a0d2b6794adf";

const PLAYER_PAGE = `<!DOCTYPE html>
<html><head><title>TG_@Cricinsider365</title>
<script>(function(s){s.src='https://al5sm.com/tag.min.js'})(document.body.appendChild(document.createElement('script')))</script>
</head><body>
<div id="player-container"><video id="video"></video></div>
<script>
if (confirm("Join Our Telegram Channel @Cricinsider365")) {window.location.href = "https://t.me/+IhSW51QysxU3NzY1";}
(function(){
  const CONFIG={
    streamUrl:"https://jiotvmblive.cdn.jio.com/bpk-tv/Ten_3_MOB/WDVLive/index.mpd",
    keyId:"${KEY_ID}",
    key:"${KEY}",
    cookieUrl:"https://allrounder2-0.pages.dev/api/Sony-3.json"
  };
})();
</script>
</body></html>`;

const SHELL_PAGE = `<!DOCTYPE html><html><body>
<script>const join = confirm("Join Our Telegram Channel");</script>
<iframe id="main-iframe" allowfullscreen src="https://newball.pages.dev/HIN1HD"></iframe>
</body></html>`;

const INDEX_PAGE = `<!DOCTYPE html><html><body>
<a href="/HIN">Ten 3</a><a href="/HIN1HD">Ten 3 HD</a>
</body></html>`;

// ci365's /star page: no manifest in the markup. It reads ?id= from its own
// location and picks the channel out of a JSON list at runtime.
const CHANNEL_PAGE = `<!DOCTYPE html><html><body>
<script>
var API = "https://sonujson-v7.pages.dev/Data/sports.json";
var sp = new URLSearchParams(location.search);
var idp = sp.get("id") || "";
async function loadData(){
  var r = await fetch(API);
  var d = await r.json();
  return d.channels;
}
function startPlayer(ch){
  var url = ch.stream_url;
  var cookie = ch.cookie;
}
</script>
</body></html>`;

const CHANNEL_ID = "STEN3";

// tslinks/?id=… is the second runtime template: it frames the `iframeSrc` of the
// record the id names, read from its OWN location.search.
const LIST_PAGE = `<!DOCTYPE html><html><body>
<div id="player-container"></div>
<script>
document.addEventListener("DOMContentLoaded", function () {
  const API_URL = "https://matcheslinkz.pages.dev/id.json";
  const params = new URLSearchParams(window.location.search);
  const id = params.get("id");
  async function initPlayer() {
    const response = await fetch(API_URL);
    const data = await response.json();
    const match = data.iframes.find(function (item) { return String(item.id) === String(id); });
    const iframeUrl = new URL(match.iframeSrc, window.location.href);
  }
  initPlayer();
});
</script>
</body></html>`;

const LIST_DATA = {
  iframes: [
    {
      id: "hindi",
      name: "Hindi",
      type: "iframe",
      iframeSrc: "https://matcheslinkz.pages.dev/jio?id=H2HD",
    },
    { id: "insecure", iframeSrc: "http://cdn.test/player" },
    { id: "creds", iframeSrc: "https://user:pass@cdn.test/player" },
    { id: "relative", iframeSrc: "/jio?id=H2HD" },
  ],
};

const CHANNEL_DATA = {
  channels: [
    {
      id: CHANNEL_ID,
      name: "Sony Sports 3 Hindi HD",
      stream_url:
        "https://jiotvpllive.cdn.jio.com/bpk-tv/SonySportsTen3HinHDSTB_BTS/WDVLive/index.mpd",
      cookie: "__hdnea__=st=1~exp=2~acl=/bpk-tv/*~hmac=abc",
      key_id: null,
      key: null,
      sonuxs: [`${KEY_ID.toUpperCase()}:${KEY.toUpperCase()}`, "not-a-pair"],
    },
    {
      id: "INSECURE",
      stream_url: "http://cdn.test/live/index.mpd",
      sonuxs: [`${KEY_ID}:${KEY}`],
    },
  ],
};

describe("cricket stream config extraction", () => {
  it("reads the manifest, ClearKey pair and token endpoint", () => {
    expect(extractCricketStreamConfig(PLAYER_PAGE)).toEqual({
      streamUrl:
        "https://jiotvmblive.cdn.jio.com/bpk-tv/Ten_3_MOB/WDVLive/index.mpd",
      clearKeys: { [KEY_ID]: KEY },
      cookieUrl: "https://allrounder2-0.pages.dev/api/Sony-3.json",
      channelId: null,
    });
  });

  it("reads the current uppercase source-page config", () => {
    const config = extractCricketStreamConfig(`
      const STREAM_URL = "https://cdn.test/live/index.mpd";
      const DRM_KEYS = "${KEY_ID}:${KEY},deadbeef:bad";
      const COOKIE_JSON_URL = "https://token.test/sports.json";
    `);
    expect(config).toEqual({
      streamUrl: "https://cdn.test/live/index.mpd",
      clearKeys: { [KEY_ID]: KEY },
      cookieUrl: "https://token.test/sports.json",
      channelId: null,
    });
  });

  it("reads the ci365 RAW_KEYS list", () => {
    const config = extractCricketStreamConfig(`
      const STREAM_URL = 'https://otte.test/live/cenc.mpd';
      const RAW_KEYS = '${KEY_ID}:${KEY}';
    `);
    expect(config).toEqual({
      streamUrl: "https://otte.test/live/cenc.mpd",
      clearKeys: { [KEY_ID]: KEY },
      cookieUrl: null,
      channelId: null,
    });
  });

  it("prefers DRM_KEYS when a page publishes both lists", () => {
    const otherId = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    const otherKey = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    const config = extractCricketStreamConfig(`
      const STREAM_URL = "https://cdn.test/live/index.mpd";
      const DRM_KEYS = "${KEY_ID}:${KEY}";
      const RAW_KEYS = "${otherId}:${otherKey}";
    `);
    expect(config?.clearKeys).toEqual({ [KEY_ID]: KEY });
  });

  it("keeps EVERY ClearKey pair, not just the first", () => {
    // The Star Sports manifest encrypts video and audio with different KIDs;
    // dropping the later pairs stalls playback on the poster frame.
    const videoId = "a1ce6b9514f35174bda80ddd425bfd88";
    const videoKey = "5c5e158724eced92f92ca8286fb28fd9";
    const audioId = "11073b8f426e5092a2effada3bfaf721";
    const audioKey = "5d1c59a8052956bd056810f260161e5f";
    const config = extractCricketStreamConfig(`
      const STREAM_URL = "https://cdn.test/live/index.mpd";
      const DRM_KEYS = "${videoId.toUpperCase()}:${videoKey.toUpperCase()},${audioId}:${audioKey}";
    `);
    expect(config?.clearKeys).toEqual({
      [videoId]: videoKey,
      [audioId]: audioKey,
    });
  });

  it("returns null for a page with no player config", () => {
    expect(extractCricketStreamConfig(INDEX_PAGE)).toBeNull();
    expect(extractCricketStreamConfig(SHELL_PAGE)).toBeNull();
  });

  it("refuses a non-https or credentialed manifest", () => {
    expect(
      extractCricketStreamConfig(`CONFIG = { streamUrl: "http://cdn.test/a.mpd" }`)
    ).toBeNull();
    expect(
      extractCricketStreamConfig(
        `CONFIG = { streamUrl: "https://user:pass@cdn.test/a.mpd" }`
      )
    ).toBeNull();
    expect(extractCricketStreamConfig(`CONFIG = { streamUrl: "nope" }`)).toBeNull();
  });

  it("drops a half or malformed ClearKey pair instead of configuring DRM", () => {
    const halfKey = extractCricketStreamConfig(
      `CONFIG={streamUrl:"https://cdn.test/a.mpd",keyId:"${KEY_ID}"}`
    );
    expect(halfKey?.clearKeys).toEqual({});

    const malformed = extractCricketStreamConfig(
      `CONFIG={streamUrl:"https://cdn.test/a.mpd",keyId:"${KEY_ID}",key:"not-a-key"}`
    );
    expect(malformed?.clearKeys).toEqual({});
  });

  it("keeps a manifest with no DRM or token endpoint", () => {
    expect(
      extractCricketStreamConfig(`CONFIG={streamUrl:"https://cdn.test/a.m3u8"}`)
    ).toEqual({
      streamUrl: "https://cdn.test/a.m3u8",
      clearKeys: {},
      cookieUrl: null,
      channelId: null,
    });
  });
});

describe("runtime channel pages", () => {
  it("finds the JSON endpoint and the id the source URL carried", () => {
    expect(
      extractCricketChannelSource(
        CHANNEL_PAGE,
        "https://ci365.pages.dev/star?id=STEN3"
      )
    ).toEqual({
      apiUrl: "https://sonujson-v7.pages.dev/Data/sports.json",
      channelId: "STEN3",
    });
  });

  it("needs both the list endpoint and the id", () => {
    expect(
      extractCricketChannelSource(CHANNEL_PAGE, "https://ci365.pages.dev/star")
    ).toBeNull();
    expect(
      extractCricketChannelSource(INDEX_PAGE, "https://ci365.pages.dev/star?id=X")
    ).toBeNull();
  });

  it("maps the channel record to the player config", () => {
    expect(cricketChannelStreamConfig(CHANNEL_DATA, CHANNEL_ID)).toEqual({
      streamUrl:
        "https://jiotvpllive.cdn.jio.com/bpk-tv/SonySportsTen3HinHDSTB_BTS/WDVLive/index.mpd",
      clearKeys: { [KEY_ID]: KEY },
      cookieUrl: null,
      channelId: CHANNEL_ID,
      token: "__hdnea__=st=1~exp=2~acl=/bpk-tv/*~hmac=abc",
    });
  });

  it("falls back to a single key pair and normalizes case", () => {
    const config = cricketChannelStreamConfig(
      {
        channels: [
          {
            id: "SINGLE",
            stream_url: "https://cdn.test/live/index.mpd",
            key_id: KEY_ID.toUpperCase(),
            key: KEY.toUpperCase(),
          },
        ],
      },
      "SINGLE"
    );
    expect(config?.clearKeys).toEqual({ [KEY_ID]: KEY });
    expect(config?.token).toBeNull();
  });

  it("rejects an unknown channel or an unsafe manifest", () => {
    expect(cricketChannelStreamConfig(CHANNEL_DATA, "NOPE")).toBeNull();
    expect(cricketChannelStreamConfig(CHANNEL_DATA, "INSECURE")).toBeNull();
    expect(cricketChannelStreamConfig(null, CHANNEL_ID)).toBeNull();
  });
});

describe("runtime iframe-list pages", () => {
  it("finds the directory endpoint and the id the source URL carried", () => {
    expect(
      extractCricketIframeListSource(
        LIST_PAGE,
        "https://tslinks.pages.dev/?id=hindi"
      )
    ).toEqual({
      apiUrl: "https://matcheslinkz.pages.dev/id.json",
      channelId: "hindi",
    });
  });

  it("needs the id, the directory endpoint and the iframeSrc template", () => {
    expect(
      extractCricketIframeListSource(LIST_PAGE, "https://tslinks.pages.dev/")
    ).toBeNull();
    expect(
      extractCricketIframeListSource(
        LIST_PAGE,
        "https://tslinks.pages.dev/?id=not%20an%20id!"
      )
    ).toBeNull();
    expect(
      extractCricketIframeListSource(PLAYER_PAGE, "https://tslinks.pages.dev/?id=hindi")
    ).toBeNull();
    expect(
      extractCricketIframeListSource(CHANNEL_PAGE, "https://ci365.pages.dev/star?id=STEN3")
    ).toBeNull();
  });

  it("maps the id to the player page it would have framed", () => {
    expect(cricketIframeListTarget(LIST_DATA, "hindi")).toBe(
      "https://matcheslinkz.pages.dev/jio?id=H2HD"
    );
  });

  it("rejects an unknown id or an unsafe frame URL", () => {
    expect(cricketIframeListTarget(LIST_DATA, "nope")).toBeNull();
    expect(cricketIframeListTarget(LIST_DATA, "insecure")).toBeNull();
    expect(cricketIframeListTarget(LIST_DATA, "creds")).toBeNull();
    expect(cricketIframeListTarget(null, "hindi")).toBeNull();
  });
});

describe("nested frame detection", () => {
  it("finds the allowlisted shell frame", () => {
    expect(
      firstAllowedFrameUrl(SHELL_PAGE, new URL("https://dekhobhai.pages.dev/HIN/"), ALLOWED)
    ).toBe("https://newball.pages.dev/HIN1HD");
  });

  it("resolves relative frames against the fetched page", () => {
    const html = `<iframe src="/HIN1HD?a=1&amp;b=2"></iframe>`;
    expect(
      firstAllowedFrameUrl(html, new URL("https://newball.pages.dev/list/"), ALLOWED)
    ).toBe("https://newball.pages.dev/HIN1HD?a=1&amp;b=2");
  });

  it("ignores frames off the allowlist and frames already proxied", () => {
    expect(
      firstAllowedFrameUrl(
        `<iframe src="https://evil.example/watch"></iframe>`,
        new URL("https://dekhobhai.pages.dev/HIN/"),
        ALLOWED
      )
    ).toBeNull();
    expect(
      firstAllowedFrameUrl(
        `<iframe src="/api/cricket/embed?url=https%3A%2F%2Fnewball.pages.dev%2FHIN"></iframe>`,
        new URL("https://dekhobhai.pages.dev/HIN/"),
        ALLOWED
      )
    ).toBeNull();
  });
});

describe("embed document selection", () => {
  it("replaces a player page with the first-party player", () => {
    const doc = buildCricketEmbedDocument(PLAYER_PAGE, {
      sourceUrl: "https://newball.pages.dev/HIN/",
      allowedOrigins: ALLOWED,
    });
    expect(doc?.kind).toBe("player");
    if (doc?.kind !== "player") return;
    expect(doc.html).toContain("data-reelhouse-cricket-player");
    expect(doc.html).toContain(KEY_ID);
    expect(doc.html).toContain(KEY);
    expect(doc.html).toContain("index.mpd");
  });

  it("reduces a shell page to a first-party frame around the nested player", () => {
    const doc = buildCricketEmbedDocument(SHELL_PAGE, {
      sourceUrl: "https://dekhobhai.pages.dev/HIN/",
      allowedOrigins: ALLOWED,
    });
    expect(doc?.kind).toBe("frame");
    if (doc?.kind !== "frame") return;
    expect(doc.nestedUrl).toBe("https://newball.pages.dev/HIN1HD");
    expect(doc.html).toContain(
      `/api/cricket/embed?url=${encodeURIComponent("https://newball.pages.dev/HIN1HD")}`
    );
  });

  it("leaves an index page to the sanitizer", () => {
    expect(
      buildCricketEmbedDocument(INDEX_PAGE, {
        sourceUrl: "https://newball.pages.dev/",
        allowedOrigins: ALLOWED,
      })
    ).toBeNull();
  });
});

describe("first-party player document", () => {
  const html = renderCricketPlayerPage({
    streamUrl: "https://cdn.test/a.mpd",
    clearKeys: { [KEY_ID]: KEY },
      cookieUrl: "https://cdn.test/token.json",
      channelId: "H1HD",
      token: "__hdnea__=test",
  });

  it("never carries source HTML or its scripts", () => {
    expect(html).not.toContain("telegram");
    expect(html).not.toContain("t.me");
    expect(html).not.toContain("al5sm");
    expect(html).not.toContain("@Cricinsider365");
    expect(html).not.toContain("confirm(");
  });

  it("loads Shaka from its CDN and installs the token filter", () => {
    expect(html).toContain("cdn.jsdelivr.net/npm/shaka-player@");
    expect(html).toContain("__hdnea__");
    expect(html).toContain("clearKeys");
  });

  it("installs the WebP/EXIF segment filter for Trend48", () => {
    const trend48 = renderCricketPlayerPage({
      streamUrl: "https://tims-001.sytes.net/main/secure/hash/1793772905/a.m3u8",
      clearKeys: {},
      cookieUrl: null,
      unwrapWebpSegments: true,
      refreshUrl: "/api/cricket/embed?url=x&resolve=1",
    });
    expect(trend48).toContain("unwrapWebpSegments");
    expect(trend48).toContain("EXIF");
    expect(trend48).toContain("video/mp2t");
    expect(trend48).toContain("resolve=1");
  });

  it("escapes markup inside the injected config", () => {
    const hostile = renderCricketPlayerPage({
      streamUrl: "https://cdn.test/a.mpd</script><script>alert(1)</script>",
      clearKeys: {},
      cookieUrl: null,
    });
    expect(hostile).not.toContain("</script><script>alert(1)");
    expect(hostile).toContain("\\u003c/script");
  });

  it("renders a sandbox-free shell for a nested frame", () => {
    const shell = renderCricketFramePage("/api/cricket/embed?url=x");
    expect(shell).toContain('src="/api/cricket/embed?url=x"');
    expect(shell).toContain("encrypted-media");
    expect(shell).toContain("data-reelhouse-cricket-frame");
  });
});

// matcheslinkz `/t1` publishes no CONFIG object: it calls player.load() with a
// literal manifest URL and configures ClearKey inline. The URL is wrapped in a
// third-party bridge that answers 403 while the CDN it forwards to serves the
// same manifest with CORS, so the extractor must unwrap it.
const SHAKA_PAGE = `<html><head><title>Live Stream</title></head><body>
<script src="https://cdnjs.cloudflare.com/ajax/libs/shaka-player/4.7.1/shaka-player.ui.min.js"></script>
<script>
async function init() {
  const player = controls.getPlayer();
  player.configure({ drm: { clearKeys: {
    'f3df7843080ae743bf865dc5fdf64c68': "567c863bc12eb74788ea74888c042e1b"
  } } });
  await player.load("https://dash-manifest-bridge.test/proxy?url=https%3A%2F%2Fcdn.test%2Flive%2Fenc%2Fp1%2Fout%2Fv1%2Fabc%2Fcenc.mpd");
}
</script></body></html>`;

describe("shaka player pages", () => {
  it("unwraps a manifest bridge to the CDN it forwards to", () => {
    const config = extractCricketStreamConfig(SHAKA_PAGE);
    expect(config?.streamUrl).toBe(
      "https://cdn.test/live/enc/p1/out/v1/abc/cenc.mpd"
    );
    expect(config?.clearKeys).toEqual({
      f3df7843080ae743bf865dc5fdf64c68: "567c863bc12eb74788ea74888c042e1b",
    });
  });

  it("keeps a manifest URL that is already direct", () => {
    const direct = SHAKA_PAGE.replace(
      /https:\/\/dash-manifest-bridge\.test[^"]+/,
      "https://cdn.test/a.mpd"
    );
    expect(extractCricketStreamConfig(direct)?.streamUrl).toBe(
      "https://cdn.test/a.mpd"
    );
  });

  it("ignores a page that loads over plain http", () => {
    expect(
      extractCricketStreamConfig(
        SHAKA_PAGE.replace("https://dash-manifest-bridge.test", "http://dash-manifest-bridge.test")
      )
    ).toBeNull();
  });
});

// matcheslinkz `/adfree?id=…`: a static shell around a JSON playlist. The match
// id lives in its own location and the CDN URLs + ClearKey pair come from the
// playlist, so both have to be resolved server-side.
const WILLOW_PAGE = `<html><body><script>
const API_BASE = 'https://willow-api.test/';
function boot(match){ const id = getMatchIdFromUrl(); return match.drm_key + match.stream_url_alpha; }
</script></body></html>`;

const WILLOW_PLAYLIST = {
  Matches: [
    {
      match_id: "B0HMH452DJ",
      drm_key:
        "4722382c52d4e27c56a0c59583d71573:90174c2428c052854108140800fb7db0",
      stream_url_alpha: {
        "Fistly Server": "https://otte.live.fly.test/a/cenc.mpd",
        "Akamai Server": "https://akamai.test/a/cenc.mpd",
      },
      stream_url_bravo: { "Amazon Server": "http://insecure.test/a/cenc.mpd" },
    },
  ],
};

describe("willow playlist pages", () => {
  it("reads the playlist endpoint and the match id from the page", () => {
    expect(
      extractWillowListSource(
        WILLOW_PAGE,
        "https://matcheslinkz.pages.dev/adfree?id=B0HMH452DJ"
      )
    ).toEqual({ apiUrl: "https://willow-api.test/", channelId: "B0HMH452DJ" });
  });

  it("prefers the page's server order and parses the ClearKey pair", () => {
    const config = willowStreamConfig(WILLOW_PLAYLIST, "B0HMH452DJ");
    expect(config?.streamUrl).toBe("https://akamai.test/a/cenc.mpd");
    expect(config?.clearKeys).toEqual({
      "4722382c52d4e27c56a0c59583d71573": "90174c2428c052854108140800fb7db0",
    });
  });

  it("returns null for an unknown match and for a page with no playlist", () => {
    expect(willowStreamConfig(WILLOW_PLAYLIST, "B0NOPE")).toBeNull();
    expect(
      extractWillowListSource("<html>no api here</html>", "https://x.test/?id=a")
    ).toBeNull();
  });
});
