// ---------------------------------------------------------------------------
// Doomsday route (/doomsday).
//
// The hero uses the same artwork, countdown and "DOOMSDAY IS COMING"
// typography as the floating promo on the home page — no live video. The
// Marvel catch-up list the home page shows in "Prepare for Doomsday" sits
// beneath it, from the same API row, so the cards and their order match the
// shelf.
// ---------------------------------------------------------------------------
import { useEffect, useState } from "react";
import MediaCard from "@/components/media/MediaCard";
import type { MediaRow as RowType } from "@/types";
import { homeRowPath } from "@/lib/home-rows";
import { useApi } from "../lib/api";
import { usePageTitle } from "../lib/page-title";
import {
  DoomsdayClock,
  DoomsdayTitle,
  useDoomsdayCountdown,
} from "../components/doomsday/DoomsdayClock";
import bgDesktop from "../assets/doomsday/desktop.webp?url";
import bgTablet from "../assets/doomsday/tablet.webp?url";
import bgPhone from "../assets/doomsday/phone.webp?url";

function ShareIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 3v12" />
      <path d="m7 8 5-5 5 5" />
      <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function DoomsdayPage() {
  usePageTitle("Prepare for Doomsday | REELHOUSE");
  // The shared footer normally sits in its own dark panel. This page runs the
  // cathedral artwork to the bottom, so the footer is flattened while mounted.
  useEffect(() => {
    document.body.classList.add("doomsday-theme");
    return () => document.body.classList.remove("doomsday-theme");
  }, []);
  // rev=2: the list gained VisionQuest, and the old URL's JSON sits in browser
  // caches for six hours. A new URL is a fresh cache key in both layers.
  const { data } = useApi<RowType>(homeRowPath("doomsday"));
  // The hero and the floating card share the same four-column clock:
  // days, hours, minutes, seconds.
  const { units, spoken } = useDoomsdayCountdown();

  const [shared, setShared] = useState(false);
  useEffect(() => {
    if (!shared) return;
    const timer = window.setTimeout(() => setShared(false), 2200);
    return () => window.clearTimeout(timer);
  }, [shared]);

  /** Copies the page URL; pasting it anywhere unfurls the Open Graph card
   *  (title, description and artwork) that the Worker serves for this route. */
  const sharePage = async () => {
    const url = `${window.location.origin}/doomsday`;
    let copied = false;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      // In-app browsers and locked-down desktops can refuse the async API.
      try {
        const field = document.createElement("textarea");
        field.value = url;
        field.setAttribute("readonly", "");
        field.style.position = "fixed";
        field.style.opacity = "0";
        document.body.appendChild(field);
        field.select();
        copied = document.execCommand("copy");
        field.remove();
      } catch {
        copied = false;
      }
    }
    setShared(copied);
  };

  return (
    <div className="red-accent relative isolate min-h-[100dvh] overflow-hidden">
      {/* Art-directed page backdrop. Vite fingerprints these into /assets/*,
          which the static layer serves with a one-year immutable policy. */}
      <div aria-hidden="true" className="doomsday-bg">
        <picture>
          <source media="(max-width: 639px)" srcSet={bgPhone} />
          <source media="(max-width: 1279px)" srcSet={bgTablet} />
          <img src={bgDesktop} alt="" decoding="async" />
        </picture>
        <div className="absolute inset-0 bg-[radial-gradient(900px_520px_at_50%_0%,rgba(225,29,42,0.14),transparent_70%)]" />
      </div>

      {/* Hero. The promo card's artwork at 16:9, with the same title and clock
          at hero scale. The hero is the size container the clock's cqw sizes
          are measured against. */}
      <section aria-label="Doomsday countdown" className="doomsday-hero">
        <img
          src="/doom-promo.webp"
          alt=""
          width={2400}
          height={1350}
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-black/5"
        />
        <div className="absolute inset-x-0 bottom-[23%] flex flex-col items-center px-2 text-center sm:px-4">
          <DoomsdayTitle variant="hero" />
          <div className="mt-[max(4px,0.75cqw)]">
            <DoomsdayClock variant="hero" units={units} spoken={spoken} />
          </div>
        </div>
      </section>

      <div className="container-rh pb-16">
        <section aria-label="Doomsday watch order">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pt-5">
            <h2 className="font-display text-3xl uppercase tracking-wide text-text sm:text-4xl">
              The complete watch order
            </h2>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={sharePage}
                aria-label={shared ? "Link copied" : "Copy a link to this page"}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] transition ${
                  shared
                    ? "border-[#7bd64a]/40 bg-[#7bd64a]/10 text-[#9be86f]"
                    : "border-white/15 bg-white/[0.04] text-text/80 hover:border-white/30 hover:text-text"
                }`}
              >
                {shared ? <CheckIcon /> : <ShareIcon />}
                {shared ? "Link copied" : "Share"}
              </button>
              {data && (
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
                  {data.items.length} titles
                </p>
              )}
            </div>
          </div>

          {data ? (
            <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 sm:gap-x-7 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-4">
              {data.items.map((item, index) => (
                <div key={item.id} className="doomsday-card relative z-0 flex min-w-0 items-center hover:z-20">
                  {/* Oversized outline rank in the gutter, tucked under the
                      poster edge and filled in on hover (7reels reference).
                      The gutter widens on small screens so two-digit ranks
                      stay readable instead of disappearing under the poster. */}
                  <span
                    aria-hidden="true"
                    className="rank-number pointer-events-none relative z-0 w-12 shrink-0 select-none text-right font-display text-[5.5rem] leading-[0.75] sm:w-20 sm:text-[8rem] lg:w-20 lg:text-[7.5rem] xl:w-32 xl:text-[10.5rem]"
                  >
                    {index + 1}
                  </span>
                  <div className="relative z-10 -ml-2 min-w-0 flex-1 sm:-ml-3">
                    <MediaCard item={item} alwaysCaption />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 sm:gap-x-7 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-4">
              {Array.from({ length: 10 }).map((_, index) => (
                <div key={index} className="aspect-[2/3] animate-pulse rounded-xl bg-white/5" />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
