// ---------------------------------------------------------------------------
// Doomsday route (/doomsday).
//
// The live Doomsday Clock stream is the whole hero: edge to edge, 16:9, with
// the player chrome hidden. The Marvel catch-up list the home page shows in
// "Prepare for Doomsday" sits beneath it, from the same API row, so the cards
// and their order match the shelf.
// ---------------------------------------------------------------------------
import { useEffect, useRef, useState } from "react";
import MediaCard from "@/components/media/MediaCard";
import type { MediaRow as RowType } from "@/types";
import { useApi } from "../lib/api";
import { usePageTitle } from "../lib/page-title";
import bgDesktop from "../assets/doomsday/desktop.webp?url";
import bgTablet from "../assets/doomsday/tablet.webp?url";
import bgPhone from "../assets/doomsday/phone.webp?url";

const CLOCK_VIDEO_KEY = "f17J3AXVK5w";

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

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11 5 6 9H3v6h3l5 4z" />
      {muted ? (
        <path d="m16 9 5 6M21 9l-5 6" />
      ) : (
        <>
          <path d="M15.5 8.5a5 5 0 0 1 0 7" />
          <path d="M18.5 6a9 9 0 0 1 0 12" />
        </>
      )}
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
  const { data } = useApi<RowType>("/api/home/rows/doomsday?rev=2");

  // The clock stream carries its own audio. Chrome refuses an unmuted autoplay
  // without a page gesture (YouTube would then paint its play logo over the
  // hero), so the player starts muted and the pill below is the gesture that
  // turns sound on. The player reports mute state through infoDelivery.
  const player = useRef<HTMLIFrameElement | null>(null);
  const [muted, setMuted] = useState(true);
  // YouTube paints its title card and pause glyph over a fresh embed until its
  // startup animation finishes (~3.5-4.5s at hero size). A neutral "connecting"
  // state covers exactly that window, then fades to the live picture.
  const [playerRevealed, setPlayerRevealed] = useState(false);
  const revealTimer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(revealTimer.current), []);

  const [shared, setShared] = useState(false);
  useEffect(() => {
    if (!shared) return;
    const timer = window.setTimeout(() => setShared(false), 2200);
    return () => window.clearTimeout(timer);
  }, [shared]);

  useEffect(() => {
    const onPlayerMessage = (event: MessageEvent) => {
      if (!/^https:\/\/(www\.)?youtube(-nocookie)?\.com$/.test(event.origin)) return;
      try {
        const payload = JSON.parse(event.data);
        if (typeof payload?.info?.muted === "boolean") setMuted(payload.info.muted);
      } catch {
        // Other postMessage traffic from the player is not JSON; ignore it.
      }
    };
    window.addEventListener("message", onPlayerMessage);
    return () => window.removeEventListener("message", onPlayerMessage);
  }, []);

  const sendPlayerCommand = (func: string) => {
    player.current?.contentWindow?.postMessage(
      JSON.stringify({ event: "command", func, args: [] }),
      "*"
    );
  };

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

  const toggleSound = () => {
    if (muted) {
      sendPlayerCommand("unMute");
      sendPlayerCommand("playVideo");
    } else {
      sendPlayerCommand("mute");
    }
    setMuted(!muted);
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

      {/* Hero. A rounded 16:9 card at every width, sized so the whole frame
          stays visible and the watch-order heading still peeks below it. */}
      <section aria-label="Doomsday clock — live" className="doomsday-hero">
        <div className="relative h-full w-full">
          <iframe
            ref={player}
            src={`https://www.youtube-nocookie.com/embed/${CLOCK_VIDEO_KEY}?autoplay=1&mute=1&controls=0&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&disablekb=1&fs=0&enablejsapi=1`}
            title="Doomsday Clock — live"
            className="pointer-events-none absolute inset-0 h-full w-full"
            allow="autoplay; encrypted-media; picture-in-picture"
            referrerPolicy="strict-origin-when-cross-origin"
            onLoad={() => {
              const frame = player.current?.contentWindow;
              frame?.postMessage(
                JSON.stringify({ event: "listening", id: "doomsday-clock" }),
                "*"
              );
              // Keep a muted autoplay from parking in the paused state, whose
              // chrome includes the title card and the video suggestions.
              window.setTimeout(() => {
                frame?.postMessage(
                  JSON.stringify({ event: "command", func: "playVideo", args: [] }),
                  "*"
                );
              }, 400);
              revealTimer.current = window.setTimeout(() => setPlayerRevealed(true), 4000);
            }}
          />
          {/* Neutral startup state — deliberately not the artwork, so it can't
              be mistaken for a thumbnail of the live picture. */}
          <div
            aria-hidden="true"
            className={`absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#050706] transition-opacity duration-700 ${
              playerRevealed ? "pointer-events-none opacity-0" : "opacity-100"
            }`}
          >
            <div className="absolute inset-0 bg-[radial-gradient(70%_60%_at_50%_45%,rgba(123,214,74,0.08),transparent_72%)]" />
            <span className="relative h-7 w-7 animate-spin rounded-full border-2 border-white/10 border-t-[#7bd64a] motion-reduce:animate-none" />
            <span className="relative text-[10px] font-semibold uppercase tracking-[0.24em] text-white/40">
              Connecting to the live clock
            </span>
          </div>
          {/* YouTube's persistent watermark and share glyph sit in the bottom
              strip even with controls=0; this vignette dissolves them into the
              dark base of the frame. */}
          <div aria-hidden="true" className="doomsday-player-shade" />
          {/* Swallows hover/tap so the player never paints its pause and
              "More videos" overlays over the hero. */}
          <span aria-hidden="true" className="absolute inset-0" />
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
                onClick={toggleSound}
                aria-label={muted ? "Unmute the live stream" : "Mute the live stream"}
                aria-pressed={!muted}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.04] px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-text/80 transition hover:border-white/30 hover:text-text"
              >
                <SpeakerIcon muted={muted} />
                {muted ? "Sound off" : "Sound on"}
              </button>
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
