"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import PosterImage from "./PosterImage";
import TrackButton from "./TrackButton";
import WatchlistButton from "./WatchlistButton";
import { PlayIcon } from "@/components/player/icons";
import { formatRating, yearOf } from "@/lib/utils";
import type { MediaSummary } from "@/types";

// Poster card used by every row and grid — reference anatomy.
//
// The artwork sits in a fixed 2:3 frame (.poster-frame, rounded, ringed,
// shadowed) with the image absolutely positioned and centered, so a source
// image whose ratio is slightly off is trimmed evenly on both edges — and
// every card in a row or grid is exactly the same shape regardless of what
// came back.
//
// On hover (pointer devices): the artwork zooms, a circular play button
// appears centered, and the title fades in over a bottom gradient. On touch
// devices the hover chrome is hidden and a small caption below the poster
// keeps every card identifiable.
// Touch devices never hover, so a hover-only intent prefetch means a phone tap
// always pays the full server render. These cards prefetch as they scroll near
// the viewport instead — capped per page load so the home page's request burst
// stays bounded (the reason prefetching was disabled in the first place).
const TOUCH_PREFETCH_BUDGET = 6;
let touchPrefetchLeft = TOUCH_PREFETCH_BUDGET;

/** Delay between hover/focus and the full prefetch (ms). */
const HOVER_INTENT_MS = 120;

export default function MediaCard({
  item,
  linkRoot,
  alwaysCaption = false,
}: {
  item: MediaSummary;
  /** Section-scoped link prefix, e.g. "/anime" — keeps the section context. */
  linkRoot?: string;
  /**
   * Show the title/meta caption on every pointer type below `lg` (the watch
   * recommendations rail); wider layouts keep the original hover-only card.
   */
  alwaysCaption?: boolean;
}) {
  // Keep cards opt-out of viewport prefetching: the home page renders a large
  // catalog and prefetching every visible destination competes with its hero.
  // Only restore Next's normal prefetch after a deliberate hover/focus pause,
  // so the card the viewer is actually about to open is ready by click time.
  const [prefetchActive, setPrefetchActive] = useState(false);
  const prefetchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (prefetchTimer.current) clearTimeout(prefetchTimer.current);
    };
  }, []);

  // Touch/no-hover pointers: prefetch once the card is close to the viewport.
  // `pointerdown` alone would only buy the ~100ms between tap and click; this
  // buys the whole scroll pause before it.
  useEffect(() => {
    if (prefetchActive || touchPrefetchLeft <= 0) return;
    if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") {
      return;
    }
    if (!window.matchMedia?.("(hover: none)").matches) return;

    const node = cardRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        if (touchPrefetchLeft <= 0) return;
        touchPrefetchLeft -= 1;
        setPrefetchActive(true);
      },
      { rootMargin: "0px 0px 240px 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [prefetchActive]);

  const beginIntentPrefetch = () => {
    if (prefetchActive || prefetchTimer.current) return;
    prefetchTimer.current = setTimeout(() => {
      prefetchTimer.current = null;
      setPrefetchActive(true);
    }, HOVER_INTENT_MS);
  };

  const cancelIntentPrefetch = () => {
    if (!prefetchActive && prefetchTimer.current) {
      clearTimeout(prefetchTimer.current);
      prefetchTimer.current = null;
    }
  };

  // linkRoot lets a section keep its context: cards in the anime section
  // link to /anime/{type}/{id} instead of leaving for /movie or /tv.
  const href = linkRoot
    ? `${linkRoot}/${item.type}/${item.tmdbId}`
    : `/${item.type}/${item.tmdbId}`;
  const rating = formatRating(item.rating);
  const year = yearOf(item.releaseDate);

  return (
    <div ref={cardRef} className="group relative w-full">
      {/* prefetch={false}: a home page renders ~200 of these cards, and Next
          prefetched every one that entered the viewport — 39 RSC requests on a
          single home load, each a route render competing with the hero image.
          Detail pages are edge-cached (ISR) now, so the click itself is cheap. */}
      <Link
        href={href}
        // `null` restores Next's normal prefetch only after hover/focus intent;
        // false keeps every untouched card out of the home-page request burst.
        prefetch={prefetchActive ? null : false}
        onMouseEnter={beginIntentPrefetch}
        onMouseLeave={cancelIntentPrefetch}
        onFocus={() => setPrefetchActive(true)}
        onPointerDown={() => setPrefetchActive(true)}
        className="block focus-visible:outline-none"
      >
        <div className="poster-frame">
          <PosterImage
            src={item.posterUrl}
            title={item.title}
            type={item.type}
            className="poster-img"
          />

          {/* Bottom gradient + centered title (hover-capable devices only —
              .poster-hover-title is forced visible on touch). */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent opacity-0 transition-opacity duration-300 [@media(hover:hover)]:group-hover:opacity-100">
            <div className="absolute inset-x-0 bottom-0 px-2 pb-3">
              <p className="poster-hover-title line-clamp-2 text-center text-sm font-semibold leading-snug text-white">
                {item.title}
              </p>
            </div>
          </div>

          {/* Centered play affordance, same media gate as the reference. */}
          <span
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 grid h-12 w-12 -translate-x-1/2 -translate-y-1/2 scale-75 place-items-center rounded-full bg-accent text-accent-ink opacity-0 transition duration-300 [@media(hover:hover)]:group-hover:scale-100 [@media(hover:hover)]:group-hover:opacity-100"
          >
            <PlayIcon size={22} />
          </span>

          {rating && (
            <span className="badge-accent absolute right-2 top-2">
              ★ {rating}
            </span>
          )}

          {/* Touch-only play cue. Pointer devices already get the centered
              circle on hover; a phone gets a small permanent mark instead of
              an unlabelled poster. */}
          <span
            aria-hidden
            className="absolute bottom-2 right-2 hidden h-8 w-8 place-items-center rounded-full bg-black/55 text-white ring-1 ring-white/20 [@media(hover:none),(pointer:coarse)]:grid"
          >
            <PlayIcon size={14} />
          </span>
        </div>
      </Link>

      {/* Quick add — occupies the top-left corner (reference bookmark chip).
          Inert while hidden, so on touch it cannot intercept taps meant for the
          title; the title page's own Add to My List covers that case. */}
      <div className="hover-reveal absolute left-2 top-2 z-10 flex items-center gap-1.5">
        <WatchlistButton item={item} variant="icon" />
        <TrackButton item={item} />
      </div>

      {/* Touch caption: on (hover: none) devices the hover title never shows,
          so identify the card here instead. Hidden entirely on hover-capable
          devices to match the reference's image-only cards. */}
      <div
        className={`mt-2 px-0.5 ${
          alwaysCaption ? "block lg:hidden" : "hidden"
        } [@media(hover:none),(pointer:coarse)]:block`}
      >
        <h3 className="truncate font-sans text-[13px] font-semibold leading-snug text-text">
          {item.title}
        </h3>
        <p className="mt-0.5 truncate text-[11px] text-muted">
          {[year, item.genres[0]].filter(Boolean).join(" · ")}
        </p>
      </div>
    </div>
  );
}
