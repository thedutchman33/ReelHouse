"use client";

import { useEffect, useState, type CSSProperties } from "react";
import DownloadDialog from "@/components/revibe/DownloadDialog";
import { loadLatestRelease } from "@/components/revibe/releases";
import PreviewScreen, {
  type PreviewView,
} from "@/components/revibe/PreviewScreen";
import { PLATFORMS, type PlatformId } from "@/components/revibe/platforms";

// ---------------------------------------------------------------------------
// ReVibe landing page.
//
// A close recreation of the reference music-app landing page the operator
// supplied (metrolist.cc): same containers, section order, type scale, Material
// 3 tokens, sticky navbar, feature mosaic, platform list, FAQ band and closing
// download panel. All of that styling lives in ./revibe.css scoped to
// `.rv-page`; this file is the markup. Copy is ReVibe's, and the download links
// come from platforms.ts.
// ---------------------------------------------------------------------------

const BLOBS = {
  squircle:
    "M0.14645 0.14645C0.23693 0.05596 0.36193 0 0.5 0C0.77614 0 1 0.22386 1 0.5C1 0.61953 1 0.73905 1 0.85858C1 0.93668 0.93668 1 0.85858 1C0.61953 1 0.38047 1 0.14142 1C0.06332 1 0 0.93668 0 0.85858C0 0.73905 0 0.61953 0 0.5C0 0.36193 0.05596 0.23693 0.14645 0.14645Z",
  note:
    "M0.87553 0.91402C0.86773 0.92106 0.85933 0.92742 0.85041 0.93306C0.80464 0.96198 0.74103 0.96178 0.6138 0.96138C0.47652 0.96094 0.33923 0.96051 0.20195 0.96007C0.19245 0.96004 0.18769 0.96003 0.185 0.95994C0.08063 0.95655 0 0.86705 0.00749 0.76289C0.00768 0.76021 0.00816 0.75548 0.00912 0.74602C0.0228 0.61113 0.03647 0.47625 0.05015 0.34136C0.06298 0.21478 0.0694 0.15149 0.10293 0.10898C0.11598 0.09242 0.13176 0.07821 0.14959 0.06694C0.19536 0.03802 0.25897 0.03822 0.3862 0.03862C0.52348 0.03906 0.66077 0.03949 0.79805 0.03993C0.80755 0.03996 0.81231 0.03997 0.815 0.04006C0.91937 0.04345 1 0.13295 0.99251 0.23711C0.99232 0.23979 0.99184 0.24452 0.99088 0.25398C0.9772 0.38887 0.96353 0.52375 0.94985 0.65864C0.93702 0.78522 0.9306 0.84851 0.89707 0.89102C0.89054 0.8993 0.88334 0.90699 0.87553 0.91402Z",
  flower:
    "M0.99691 0.5C0.99691 0.51795 0.99072 0.53589 0.97834 0.55042C0.95303 0.58011 0.92773 0.6098 0.90242 0.6395C0.89181 0.65195 0.8854 0.66742 0.8841 0.68373C0.881 0.72262 0.8779 0.76151 0.87479 0.8004C0.87176 0.83845 0.84154 0.86866 0.80349 0.8717C0.7646 0.8748 0.72571 0.8779 0.68683 0.88101C0.67052 0.88231 0.65504 0.88872 0.64259 0.89933C0.6129 0.92463 0.58321 0.94994 0.55351 0.97524C0.52446 1 0.48173 1 0.45268 0.97524C0.42298 0.94994 0.39329 0.92463 0.3636 0.89933C0.35115 0.88872 0.33567 0.88231 0.31936 0.88101C0.28048 0.8779 0.24159 0.8748 0.2027 0.8717C0.16465 0.86866 0.13443 0.83845 0.1314 0.8004C0.12829 0.76151 0.12519 0.72262 0.12209 0.68373C0.12079 0.66742 0.11437 0.65195 0.10377 0.6395C0.07846 0.6098 0.05316 0.58011 0.02785 0.55042C0.00309 0.52137 0.00309 0.47863 0.02785 0.44958C0.05316 0.41989 0.07846 0.3902 0.10377 0.3605C0.11437 0.34805 0.12079 0.33258 0.12209 0.31627C0.12519 0.27738 0.12829 0.23849 0.1314 0.1996C0.13443 0.16155 0.16465 0.13134 0.2027 0.1283C0.24159 0.1252 0.28048 0.1221 0.31936 0.11899C0.33567 0.11769 0.35115 0.11128 0.3636 0.10067C0.39329 0.07537 0.42298 0.05006 0.45268 0.02476C0.48173 0 0.52446 0 0.55351 0.02476C0.58321 0.05006 0.6129 0.07537 0.64259 0.10067C0.65504 0.11128 0.67052 0.11769 0.68683 0.11899C0.72571 0.1221 0.7646 0.1252 0.80349 0.1283C0.84154 0.13134 0.87176 0.16155 0.87479 0.1996C0.8779 0.23849 0.881 0.27738 0.8841 0.31627C0.8854 0.33258 0.89181 0.34805 0.90242 0.3605C0.92773 0.3902 0.95303 0.41989 0.97834 0.44958C0.99072 0.46411 0.99691 0.48205 0.99691 0.5Z",
  arch:
    "M0.5 0C0.76324 0 0.97663 0.21339 0.97663 0.47663C0.97663 0.5711 0.97663 0.66558 0.97663 0.76005C0.97663 0.90692 0.81913 1 0.69047 0.92916C0.66856 0.9171 0.64665 0.90504 0.62475 0.89298C0.58981 0.87374 0.55058 0.86366 0.5107 0.86366C0.50357 0.86366 0.49643 0.86366 0.4893 0.86366C0.44942 0.86366 0.41019 0.87374 0.37525 0.89298C0.35335 0.90504 0.33144 0.9171 0.30953 0.92916C0.18087 1 0.02337 0.90692 0.02337 0.76005C0.02337 0.66558 0.02337 0.5711 0.02337 0.47663C0.02337 0.21339 0.23676 0 0.5 0Z",
  seal:
    "M0.5 0.02182C0.5488 0.02182 0.59759 0.0404 0.63487 0.07755C0.66537 0.10794 0.70524 0.12715 0.74802 0.13204C0.85261 0.14401 0.92781 0.23831 0.91621 0.34294C0.91146 0.38573 0.92131 0.42888 0.94415 0.46537C1 0.5546 0.97316 0.6722 0.88413 0.72836C0.84771 0.75133 0.82012 0.78593 0.80583 0.82654C0.77088 0.92584 0.66221 0.97818 0.56279 0.94358C0.52213 0.92943 0.47787 0.92943 0.43721 0.94358C0.33779 0.97818 0.22912 0.92584 0.19417 0.82654C0.17988 0.78593 0.15229 0.75133 0.11587 0.72836C0.02684 0.6722 0 0.5546 0.05585 0.46537C0.07869 0.42888 0.08854 0.38573 0.08379 0.34294C0.07219 0.23831 0.14739 0.14401 0.25198 0.13204C0.29476 0.12715 0.33463 0.10794 0.36513 0.07755C0.40241 0.0404 0.4512 0.02182 0.5 0.02182Z",
  shield:
    "M0.5 0.04284C0.53375 0.04284 0.56751 0.05304 0.59641 0.07343C0.70374 0.14917 0.81108 0.22491 0.91841 0.30066C0.9759 0.34122 1 0.41468 0.97772 0.48142C0.93726 0.60258 0.89681 0.72374 0.85636 0.84489C0.83397 0.91195 0.77121 0.95716 0.70052 0.95716C0.56684 0.95716 0.43316 0.95716 0.29948 0.95716C0.22879 0.95716 0.16603 0.91195 0.14364 0.84489C0.10319 0.72374 0.06274 0.60258 0.02228 0.48142C0 0.41468 0.0241 0.34122 0.08159 0.30066C0.18892 0.22491 0.29626 0.14917 0.40359 0.07343C0.43249 0.05304 0.46625 0.04284 0.5 0.04284Z",
} as const;

const NAV_LINKS = [
  { href: "#desktop", label: "Showcase", icon: "devices" },
  { href: "#features", label: "Features", icon: "tune" },
  { href: "#platforms", label: "Platforms", icon: "devices" },
  { href: "#faq", label: "FAQ", icon: "help" },
];

const LYRICS_LINES = [
  { delay: "0s", words: ["Never", "gonna", "give", "you", "up"] },
  { delay: "-6s", words: ["Never", "gonna", "let", "you", "down"] },
  { delay: "-3s", words: ["Never", "gonna", "say", "goodbye"] },
];

const FAQ = [
  {
    q: "Which platforms does ReVibe run on?",
    body:
      "ReVibe works on Android 7 and newer, iOS 17 and newer, Linux, macOS 15 and newer (Apple silicon and Intel), and Windows 10 and newer. Pick your device above to get the right build and install steps.",
    link: { href: "#platforms", label: "See platform requirements" },
  },
  {
    q: "Can I import my Spotify playlists?",
    body:
      "Yes. Paste a public Spotify playlist link without signing in, or sign in on Spotify’s own page to pull your playlists and liked songs. Every track is matched against the catalog before it lands in your library.",
  },
  {
    q: "What happens when a track doesn’t match?",
    body:
      "Confident matches import automatically. Uncertain ones are held for your review, so you can approve the right version or skip the track instead of adding the wrong song.",
  },
  {
    q: "Do I need an account to listen?",
    body:
      "No. ReVibe plays without signing in. A Spotify sign-in is optional and only used to pull your playlists and liked songs; you can also import a public link without one.",
  },
  {
    q: "Is ReVibe free?",
    body:
      "Yes. The app is free to download and use, with no audio or banner ads and no subscription in the player.",
  },
  {
    q: "Can I listen offline?",
    body:
      "Yes. Download albums, playlists or individual tracks ahead of time, or leave caching on and ReVibe keeps recent playback available without a connection.",
  },
];

function BlobIcon({
  path,
  fill,
  glyph,
  glyphColor,
}: {
  path: string;
  fill: string;
  glyph: string;
  glyphColor: string;
}) {
  return (
    <div style={{ position: "relative" }} className="features__icon">
      <svg
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          zIndex: 0,
          pointerEvents: "none",
        }}
      >
        <path d={path} fill={fill} fillOpacity={1} />
      </svg>
      <div style={{ position: "relative", zIndex: 1 }}>
        <span
          className="features__icon-glyph material-symbols-rounded"
          style={{ color: glyphColor }}
          aria-hidden="true"
        >
          {glyph}
        </span>
      </div>
    </div>
  );
}

function Glyph({ name }: { name: string }) {
  return (
    <span className="material-symbols-rounded" aria-hidden="true">
      {name}
    </span>
  );
}

export default function ReVibePage() {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [platformId, setPlatformId] = useState<PlatformId>("android");
  const [view, setView] = useState<PreviewView>("home");
  const [lyricsPaused, setLyricsPaused] = useState(false);

  // Warm the release lookup on arrival so the download dialog opens with the
  // build already resolved instead of showing its checking state. The request
  // is deduplicated for a minute, so opening the dialog reuses it.
  useEffect(() => {
    void loadLatestRelease().catch(() => {
      /* The dialog retries on open; a prefetch failure is never surfaced. */
    });
  }, []);

  const openDownload = (id?: PlatformId) => {
    if (id) setPlatformId(id);
    setDrawerOpen(false);
    setDialogOpen(true);
  };

  return (
    <div className="rv-page">
      <a href="#main" className="skip-link">
        Skip to main content
      </a>

      <header className="navbar">
        <div className="container navbar__inner">
          <a href="/revibe" className="navbar__brand" aria-label="ReVibe home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="navbar__brand-mark"
              src="/revibe/logo.svg"
              alt=""
              width={58}
              height={58}
            />
            <span>ReVibe</span>
          </a>

          <nav className="navbar__links" aria-label="Main">
            {NAV_LINKS.map((link) => (
              <a key={link.href} href={link.href}>
                {link.label}
              </a>
            ))}
            <a href="/" className="btn btn-sm rv-back-home">
              <Glyph name="arrow_back" /> Reelhouse
            </a>
            <button
              type="button"
              className="btn btn-filled btn-sm"
              aria-haspopup="dialog"
              onClick={() => openDownload()}
            >
              <Glyph name="download" /> Download
            </button>
          </nav>

          <button
            className="icon-button navbar__menu"
            type="button"
            aria-expanded={drawerOpen}
            aria-controls="mobile-navigation"
            aria-label={drawerOpen ? "Close navigation" : "Open navigation"}
            onClick={() => setDrawerOpen((open) => !open)}
          >
            <Glyph name={drawerOpen ? "close" : "menu"} />
          </button>
        </div>

        {drawerOpen && (
          <nav id="mobile-navigation" className="navbar__drawer" aria-label="Mobile">
            <div className="container">
              {NAV_LINKS.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setDrawerOpen(false)}
                >
                  <Glyph name={link.icon} />
                  {link.label}
                </a>
              ))}
              <button
                type="button"
                className="navbar__drawer-download"
                onClick={() => openDownload()}
              >
                <Glyph name="download" /> Download
              </button>
              <a
                href="/"
                className="navbar__drawer-download rv-back-home"
                onClick={() => setDrawerOpen(false)}
              >
                <Glyph name="arrow_back" /> Reelhouse
              </a>
            </div>
          </nav>
        )}
      </header>

      {/* A div, not <main>: the app shell already renders one, and nested
          main landmarks are invalid. */}
      <div id="main">
        <section className="hero" aria-labelledby="hero-title">
          <div className="container">
            <div className="hero__layout">
              <div className="hero__copy">
                <h1 id="hero-title">
                  Music <span>without the noise</span>
                </h1>
                <p className="hero__lede">
                  A free music player for Android, iOS, Windows, macOS, and Linux.
                  No ads, no clutter, just your music.
                </p>
                <div className="hero__actions">
                  <button
                    type="button"
                    className="btn btn-filled btn-lg"
                    aria-haspopup="dialog"
                    onClick={() => openDownload()}
                  >
                    <Glyph name="download" /> Download ReVibe
                  </button>
                  <a href="#features" className="btn btn-outlined btn-lg">
                    <Glyph name="tune" /> Explore features
                  </a>
                </div>
              </div>

              <div className="hero__signal">
                <div className="hero__signal-body">
                  <strong>Connect Spotify</strong>
                  <p>
                    Import your playlists and liked songs from Spotify, or paste a
                    public link. Matches are checked before they land in your library.
                  </p>
                  <a
                    className="hero__signal-link"
                    href="https://github.com/thedutchman33/revibe"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Source on GitHub
                    <Glyph name="arrow_outward" />
                  </a>
                </div>
                <dl className="hero__stats" aria-label="Spotify import details">
                  <div>
                    <dt>Import</dt>
                    <dd>Playlists</dd>
                  </div>
                  <div>
                    <dt>Match</dt>
                    <dd>Auto</dd>
                  </div>
                  <div>
                    <dt>Sign-in</dt>
                    <dd>Optional</dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </section>

        <section id="desktop" className="showcase" aria-label="ReVibe app previews">
          <div className="container">
            <header className="showcase__heading">
              <p>
                Take a look around before you install.
                <br />
                Flip between Home, Library, and Player on desktop and mobile.
              </p>
              <div className="view-switch" role="group" aria-label="App preview">
                {(
                  [
                    { id: "home", label: "Home" },
                    { id: "library", label: "Library" },
                    { id: "player", label: "Player" },
                  ] as const
                ).map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    aria-pressed={view === entry.id}
                    onClick={() => setView(entry.id)}
                  >
                    {entry.label}
                  </button>
                ))}
              </div>
            </header>

            <div className="showcase__mosaic">
              <figure
                className="preview-tile preview-tile--desktop"
                style={{ "--preview-ratio": "1917 / 1128" } as CSSProperties}
              >
                <figcaption>
                  <span className="preview-tile__label">
                    <Glyph name="desktop_windows" />
                    <strong>Desktop</strong>
                  </span>
                  <span className="preview-tile__detail">Windows/Linux/macOS</span>
                </figcaption>
                <div className="preview-tile__screen">
                  <PreviewScreen variant="desktop" view={view} />
                </div>
              </figure>

              <figure
                className="preview-tile preview-tile--android"
                style={{ "--preview-ratio": "720 / 1600" } as CSSProperties}
              >
                <figcaption>
                  <span className="preview-tile__label">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/icons/android.svg" alt="" width={22} height={22} />
                    <strong>Android</strong>
                  </span>
                  <span className="preview-tile__detail">Android 7 and newer</span>
                </figcaption>
                <div className="preview-tile__screen">
                  <PreviewScreen variant="android" view={view} />
                </div>
              </figure>

              <figure
                className="preview-tile preview-tile--ios"
                style={{ "--preview-ratio": "720 / 1600" } as CSSProperties}
              >
                <figcaption>
                  <span className="preview-tile__label">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/icons/apple.svg" alt="" width={22} height={22} />
                    <strong>iOS</strong>
                  </span>
                  <span className="preview-tile__detail">iOS 17 and newer</span>
                </figcaption>
                <div className="preview-tile__screen">
                  <PreviewScreen variant="ios" view={view} />
                </div>
              </figure>
            </div>
          </div>
        </section>

        <section
          id="features"
          className={`features section-band${lyricsPaused ? " is-paused" : ""}`}
          aria-labelledby="features-title"
        >
          <div className="container">
            <h2 id="features-title" className="sr-only">
              ReVibe features
            </h2>
            <div className="features__grid">
              <article className="features__card features__card--1">
                <div className="features__top">
                  <BlobIcon
                    path={BLOBS.squircle}
                    fill="var(--md-sys-color-primary)"
                    glyph="block"
                    glyphColor="var(--md-sys-color-on-primary)"
                  />
                  <span className="features__label">Ad-free listening</span>
                </div>
                <div className="features__copy">
                  <h3>Keep playing with the screen off</h3>
                  <p>
                    Listen to your music without ad breaks, even when you lock your
                    phone or switch apps.
                  </p>
                </div>
              </article>

              <article className="features__card features__card--2">
                <div className="features__top">
                  <BlobIcon
                    path={BLOBS.note}
                    fill="var(--md-sys-color-secondary-container)"
                    glyph="lyrics"
                    glyphColor="var(--md-sys-color-on-secondary-container)"
                  />
                  <span className="features__label">Synced lyrics</span>
                  <button
                    type="button"
                    className="lyrics-toggle"
                    aria-label={lyricsPaused ? "Play lyrics animation" : "Pause lyrics animation"}
                    aria-pressed={lyricsPaused}
                    onClick={() => setLyricsPaused((paused) => !paused)}
                  >
                    <Glyph name={lyricsPaused ? "play_arrow" : "pause"} />
                  </button>
                </div>
                <div className="features__lyrics" aria-hidden="true">
                  {LYRICS_LINES.map((line) => (
                    <div
                      key={line.delay}
                      className="lyrics-line"
                      style={{ "--line-delay": line.delay } as CSSProperties}
                    >
                      {line.words.map((word, wordIndex) => (
                        <span
                          key={`${word}-${wordIndex}`}
                          className="lyrics-word"
                          style={{ "--word": wordIndex } as CSSProperties}
                        >
                          {word}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="features__copy">
                  <h3>Follow along, word by word</h3>
                  <p>
                    Read along with timed lyrics, translations, and romanization
                    whenever a track has them.
                  </p>
                </div>
              </article>

              <article className="features__card features__card--3">
                <div className="features__top">
                  <BlobIcon
                    path={BLOBS.flower}
                    fill="var(--md-sys-color-tertiary-container)"
                    glyph="library_music"
                    glyphColor="var(--md-sys-color-on-tertiary-container)"
                  />
                  <span className="features__label">Connect Spotify</span>
                </div>
                <div className="features__copy">
                  <h3>Your playlists, one link away</h3>
                  <p>
                    Paste a public playlist link, or sign in to pull your playlists and
                    liked songs. Importing is metadata-only — playback stays in ReVibe.
                  </p>
                </div>
              </article>

              <article className="features__card features__card--4">
                <div className="features__top">
                  <BlobIcon
                    path={BLOBS.arch}
                    fill="var(--md-sys-color-primary-container)"
                    glyph="file_download"
                    glyphColor="var(--md-sys-color-on-primary-container)"
                  />
                  <span className="features__label">Playlist import</span>
                </div>
                <div className="features__copy">
                  <h3>Every track matched first</h3>
                  <p>
                    CSV, TXT, M3U and XSPF exports import too. Confident matches land
                    automatically; uncertain ones wait for your review.
                  </p>
                </div>
              </article>

              <article className="features__card features__card--5">
                <div className="features__top">
                  <BlobIcon
                    path={BLOBS.seal}
                    fill="var(--md-sys-color-secondary-container)"
                    glyph="download_for_offline"
                    glyphColor="var(--md-sys-color-on-secondary-container)"
                  />
                  <span className="features__label">Offline listening</span>
                </div>
                <div className="features__copy">
                  <h3>Take your music offline</h3>
                  <p>
                    Download tracks and playlists ahead of time, or cache songs as you
                    listen, so you’re covered without signal.
                  </p>
                </div>
              </article>

              <article className="features__card features__card--6">
                <div className="features__top">
                  <BlobIcon
                    path={BLOBS.shield}
                    fill="var(--md-sys-color-primary-container)"
                    glyph="tune"
                    glyphColor="var(--md-sys-color-on-primary-container)"
                  />
                  <span className="features__label">Audio controls</span>
                </div>
                <ul className="features__controls" aria-hidden="true">
                  <li>
                    Tempo<strong>1.10×</strong>
                  </li>
                  <li>
                    Pitch<strong>+1 st</strong>
                  </li>
                  <li>
                    Sleep timer<strong>30 min</strong>
                  </li>
                  <li>
                    Skip silence<strong>On</strong>
                  </li>
                  <li>
                    Normalize<strong>On</strong>
                  </li>
                </ul>
                <div className="features__copy">
                  <h3>Dial in how it sounds</h3>
                  <p>
                    Skip dead air, set a sleep timer, even out volume, tweak tempo and
                    pitch, or shape the sound with an equalizer.
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>

        <section id="import" className="import" aria-labelledby="import-title">
          <div className="container">
            <header className="import__heading">
              <p className="import__eyebrow">Spotify import</p>
              <h2 id="import-title">From Spotify to ReVibe</h2>
              <p>
                Three steps, no playback hand-off. Bring the playlists you already
                built and keep listening in ReVibe.
              </p>
            </header>
            <ol className="import__steps">
              <li className="import__step">
                <span className="import__number" aria-hidden="true">
                  01
                </span>
                <h3>Paste a link</h3>
                <p>
                  Drop in a public Spotify playlist link. ReVibe reads the track list
                  and queues it for matching — no sign-in needed.
                </p>
              </li>
              <li className="import__step">
                <span className="import__number" aria-hidden="true">
                  02
                </span>
                <h3>Or sign in</h3>
                <p>
                  Sign in on Spotify’s own page to pull your playlists and liked
                  songs. Importing is metadata-only; playback stays in ReVibe.
                </p>
              </li>
              <li className="import__step">
                <span className="import__number" aria-hidden="true">
                  03
                </span>
                <h3>Review the matches</h3>
                <p>
                  Confident matches import automatically. Uncertain tracks wait for
                  your review, so the wrong song never lands in your library.
                </p>
              </li>
            </ol>
          </div>
        </section>

        <section id="platforms" className="platforms">
          <div className="container platforms__layout">
            <header>
              <h2>
                Pick your
                <br />
                <span>platform</span>
              </h2>
              <p>Choose your device to grab the right build and quick install steps.</p>
            </header>
            <div className="platforms__list">
              {PLATFORMS.map((platform) => (
                <button
                  key={platform.id}
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => openDownload(platform.id)}
                >
                  <span className="platforms__icon">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={platform.icon} alt="" />
                  </span>
                  <span className="platforms__name">
                    <strong>{platform.name}</strong>
                    <small>{platform.requirement}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        <section id="faq" className="faq section-band">
          <div className="container faq__layout">
            <header>
              <h2>Common questions</h2>
            </header>
            <div>
              <div className="faq__list">
                {FAQ.map((item) => (
                  <details key={item.q} className="faq-disclosure">
                    <summary className="faq__question">
                      <h3>
                        {item.q}{" "}
                        <span className="faq__mark material-symbols-rounded" aria-hidden="true">
                          add
                        </span>
                      </h3>
                    </summary>
                    <div className="faq__answer">
                      <p>{item.body}</p>
                      {item.link && (
                        <p>
                          <a href={item.link.href}>{item.link.label}</a>
                        </p>
                      )}
                    </div>
                  </details>
                ))}
              </div>
              <a href="#platforms" className="btn btn-tonal faq__more">
                Get the app <Glyph name="arrow_outward" />
              </a>
            </div>
          </div>
        </section>

        <section className="download" aria-labelledby="download-title">
          <div className="container">
            <div className="download__panel">
              <div className="download__copy">
                <h2 id="download-title">
                  Ready to <span>listen?</span>
                </h2>
                <p>
                  Grab the latest build for your device straight from the ReVibe
                  release channel.
                </p>
              </div>
              <div className="download__actions">
                <button
                  type="button"
                  className="btn btn-filled btn-lg"
                  aria-haspopup="dialog"
                  onClick={() => openDownload()}
                >
                  <Glyph name="download" /> Download ReVibe
                </button>
                <a href="/" className="btn btn-outlined">
                  <Glyph name="arrow_back" /> Back to Reelhouse
                </a>
              </div>
            </div>
          </div>
        </section>
      </div>

      <footer className="footer">
        <div className="container">
          <div className="footer__top">
            <a href="/revibe" className="footer__brand" aria-label="ReVibe home">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/revibe/logo.svg" alt="" width={50} height={50} loading="lazy" />
              <strong>ReVibe</strong>
            </a>
          </div>

          <nav className="footer__links" aria-label="Footer">
            <a href="#desktop">
              Showcase <Glyph name="arrow_outward" />
            </a>
            <a href="#features">Features</a>
            <a href="#platforms">Platforms</a>
            <a href="#faq">FAQ</a>
            <a href="/">
              Reelhouse <Glyph name="arrow_outward" />
            </a>
            <a href="/terms">Terms</a>
            <a
              href="https://github.com/thedutchman33/revibe"
              target="_blank"
              rel="noreferrer"
            >
              GitHub <Glyph name="arrow_outward" />
            </a>
          </nav>

          <div className="footer__bottom">
            <p>
              ReVibe is a music player for every screen you own. Your library,
              playlists and playback position stay in sync across Android, iOS,
              Windows, macOS and Linux.
            </p>
            <p>
              ReVibe is a Reelhouse project and isn’t affiliated with any music
              streaming service. Playback uses the accounts and sources you connect
              yourself.
            </p>
            <p>
              Built by <a href="/">Reelhouse</a>. Downloads are published per platform
              from the ReVibe release channel.
            </p>
          </div>
        </div>
      </footer>

      <DownloadDialog
        open={dialogOpen}
        platformId={platformId}
        onSelect={setPlatformId}
        onClose={() => setDialogOpen(false)}
      />
    </div>
  );
}
