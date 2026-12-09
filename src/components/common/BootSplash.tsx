"use client";

import { useEffect, useState } from "react";

// ---------------------------------------------------------------------------
// First-paint brand splash.
//
// This is the "opening the site" counterpart to PageLoader: it is part of the
// server-rendered layout and starts visible, so it covers the page while the
// document streams down. The homepage is fully built behind it; the splash
// simply fades away when there is nothing left to wait for.
//
// It used to wait for window `load`, which on this site means every hero
// backdrop (350–405 KB each), the logo and the fonts — several seconds of a
// curtain that also swallows taps, because it sits at z-index 10000 with
// pointer-events: auto.
//
// It now waits for nothing JavaScript controls. The curtain lifts on a CSS
// timer (.rh-boot-splash in globals.css): fade at 1.1s, taps accepted at
// 1.44s, both measured from the splash's own first paint. That is what makes
// an early tap work on a slow link — the server-rendered <a> tags are already
// underneath it, so once the curtain stops taking pointer events a finger
// reaches a real link and the browser does a normal navigation, with no
// hydration involved. Before this, the release lived in the effect below, so
// it could not start until React hydrated (~6s at 400kbps) and the CSS
// failsafe only fired at 7s: every tap in between hit the curtain and died.
//
// This effect is now only a SHORTENER: it can drop the curtain early (a repeat
// visit in the same tab, or a warm load that hydrates in under a second) but
// it can never hold it up. The CSS timer also means a client bundle that never
// executes can no longer strand the site behind a black screen.
//
// PageLoader (the neon wordmark) is still the route-transition loader. This
// one only runs once, on the initial document load.
// ---------------------------------------------------------------------------

/**
 * Keep the brand on screen long enough to read, measured from first paint.
 * Must match the 1100ms hold in .rh-boot-splash's fade animation — CSS is what
 * actually releases the curtain; this constant only lets the effect release it
 * EARLIER than that (repeat visits) and keep the two timings in one place.
 */
const MIN_VISIBLE_MS = 1100;

/**
 * Phones get the same brand beat, compressed: the CSS curtain is shortened to
 * 620ms below 768px, and this keeps the JS minimum in step with it.
 */
const PHONE_MIN_VISIBLE_MS = 620;

/** A repeat visit in the same tab already knows the brand — barely hold it. */
const REPEAT_VISIBLE_MS = 240;

/** Fonts are cosmetic; never let a slow font file hold the curtain. */
const FONT_WAIT_MS = 500;

/** Absolute ceiling from first paint, whatever the network is still doing. */
const MAX_CURTAIN_MS = 2500;

/** Set once the splash has released, so repeat visits skip the hold. */
const SEEN_KEY = "reelhouse:booted";

function hasBooted(): boolean {
  try {
    return window.sessionStorage.getItem(SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

function markBooted(): void {
  try {
    window.sessionStorage.setItem(SEEN_KEY, "1");
  } catch {
    // Storage disabled: every load is treated as a first visit.
  }
}

/**
 * Interactive document — DOMContentLoaded. Scripts are still loading at this
 * point (they are async), but every link and the whole layout are already
 * rendered, so the page is usable the moment the curtain lifts.
 */
function whenInteractive(): Promise<void> {
  if (document.readyState !== "loading") return Promise.resolve();
  return new Promise((resolve) => {
    document.addEventListener("DOMContentLoaded", () => resolve(), {
      once: true,
    });
  });
}

/** Settle on `promise`, or after `ms` — whichever comes first. */
function capped(promise: Promise<unknown>, ms: number): Promise<void> {
  return Promise.race([
    promise.then(
      () => undefined,
      () => undefined
    ),
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, ms);
    }),
  ]);
}

/**
 * Milliseconds left of the minimum display time. `performance.now()` is
 * measured from navigation start, and the first-contentful-paint entry is the
 * splash's own first paint, so a slow hydration does not add another second of
 * splash after the page has already been ready for a while.
 *
 * Falls back to the full minimum when the Paint Timing API is unavailable.
 */
function remainingMinimum(minimumMs: number): number {
  try {
    const paint = performance
      .getEntriesByType("paint")
      .find((entry) => entry.name === "first-contentful-paint");
    if (!paint) return minimumMs;
    return Math.max(0, paint.startTime + minimumMs - performance.now());
  } catch {
    return minimumMs;
  }
}

export default function BootSplash() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const phone = window.matchMedia("(max-width: 767px)").matches;
    const visitMinimum = hasBooted()
      ? REPEAT_VISIBLE_MS
      : phone
        ? PHONE_MIN_VISIBLE_MS
        : MIN_VISIBLE_MS;

    const minimum = new Promise<void>((resolve) => {
      window.setTimeout(resolve, remainingMinimum(visitMinimum));
    });
    const fonts = capped(
      Promise.resolve(document.fonts?.ready ?? null),
      FONT_WAIT_MS
    );
    const page = capped(
      Promise.all([whenInteractive(), fonts]),
      MAX_CURTAIN_MS
    );

    Promise.all([page, minimum]).then(() => {
      if (cancelled) return;
      markBooted();
      // Two frames so the loaded page paints underneath before the fade.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (!cancelled) setReady(true);
        });
      });
    });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      className="rh-boot-splash"
      data-ready={ready ? "true" : "false"}
      aria-hidden={ready}
    >
      <div className="rh-boot-stage">
        {/* Same wordmark asset as the navbar: white REEL / red HOUSE. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="rh-boot-logo"
          src="/logo.png"
          alt=""
          width={720}
          height={242}
          fetchPriority="high"
          decoding="async"
          draggable={false}
        />

        <p className="rh-boot-loading">Loading</p>
        <div className="rh-boot-track" aria-hidden="true">
          <span className="rh-boot-fill" />
        </div>
      </div>

      <span className="sr-only" role="status" aria-live="polite">
        Loading Reelhouse
      </span>
    </div>
  );
}
