// ---------------------------------------------------------------------------
// Doomsday promo — the floating landscape card under the navbar.
//
// Fixed to the viewport so it travels with the bar, flush with the bar's right
// corner. It scales down on phones/tablets and keeps its 340px desktop size.
//
// The artwork is cropped from the bottom only (the head is never cut) and sits
// on a borderless glass shell. Expanding and minimizing eases the height
// between the two measured states instead of jumping; the contents cross-fade.
//
// The countdown and title come from the shared Doomsday module, so this card
// and the /doomsday hero always show the same clock and typography.
// ---------------------------------------------------------------------------
import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "../../router";
import {
  DoomsdayClock,
  DoomsdayTitle,
  useDoomsdayCountdown,
} from "../doomsday/DoomsdayClock";

export function DoomsdayPromo() {
  const { units, spoken } = useDoomsdayCountdown();
  const [minimized, setMinimized] = useState(false);
  const [pressed, setPressed] = useState(false);
  const fullRef = useRef<HTMLDivElement>(null);
  const miniRef = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<{ full: number; mini: number } | null>(null);

  // Both states stay mounted (one transparent) so their natural heights can be
  // measured; the wrapper's height then eases between them.
  useLayoutEffect(() => {
    const measure = () => {
      const full = fullRef.current?.offsetHeight ?? 0;
      const mini = miniRef.current?.offsetHeight ?? 0;
      if (!full || !mini) return;
      setSizes((prev) =>
        prev && prev.full === full && prev.mini === mini ? prev : { full, mini },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (fullRef.current) observer.observe(fullRef.current);
    if (miniRef.current) observer.observe(miniRef.current);
    return () => observer.disconnect();
  }, []);

  const height = sizes ? (minimized ? sizes.mini : sizes.full) : undefined;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(var(--rh-nav-h)+0.5rem)] z-40 px-2 sm:px-8 lg:px-11">
      <div className="pointer-events-auto mx-auto flex max-w-[1920px] justify-end">
        {/* Lift with relative `top`, never transform: a transformed ancestor
            becomes a backdrop root and would switch the glass blur off. The
            same offset is the touch press: 1px down while a finger is held. */}
        <div
          onPointerDown={(event) => {
            if (event.pointerType !== "mouse") setPressed(true);
          }}
          onPointerUp={() => setPressed(false)}
          onPointerCancel={() => setPressed(false)}
          onPointerLeave={() => setPressed(false)}
          className={`rh-doomsday-promo group relative w-[min(250px,64vw)] transition-[top] ease-out sm:w-[min(290px,44vw)] lg:w-[min(320px,34vw)] xl:w-[340px] ${
            pressed ? "top-0.5 duration-100" : "top-0 duration-300 hover:-top-0.5"
          }`}
        >
          {/* Shadow sits outside the clipping wrapper so the height animation and
              the rounded corners cannot cut it off. */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 rounded-2xl transition-shadow duration-300 ${
              pressed
                ? "shadow-[0_8px_24px_-10px_rgba(0,0,0,0.9)]"
                : "shadow-[0_18px_50px_-12px_rgba(0,0,0,0.8)] group-hover:shadow-[0_24px_60px_-14px_rgba(0,0,0,0.85)]"
            }`}
          />

          {/* The glass lives on this shell, not on the fading layers: an opacity
              transition on an ancestor would make it a backdrop root and stop
              its children's blur from painting until the fade finished. The
              shell never fades, so the glass is blurred from the first frame. */}
          <div
            className="relative overflow-hidden rounded-2xl bg-[rgb(10_11_12/0.55)] backdrop-blur-xl backdrop-saturate-150 transition-[height] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ height: height === undefined ? undefined : `${height}px` }}
          >
            {/* Full card */}
            <div
              ref={fullRef}
              aria-hidden={minimized}
              className={`absolute inset-x-0 top-0 transition-opacity duration-300 ${
                minimized ? "pointer-events-none opacity-0" : "opacity-100"
              }`}
            >
              <article className="relative overflow-hidden rounded-2xl">
                <div className="relative aspect-[19/10] overflow-hidden">
                  {/* object-top: keep the whole head and crop only the lower edge. */}
                  <img
                    src="/doom-promo.webp"
                    alt=""
                    width={2400}
                    height={1350}
                    decoding="async"
                    className="absolute inset-0 h-full w-full object-cover object-top transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                  />

                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-black/5"
                  />

                  <div className="absolute inset-x-0 bottom-0 flex flex-col items-center px-2.5 pb-[4%] text-center">
                    <DoomsdayTitle />
                    <div className="mt-[clamp(4px,0.9vw,7px)]">
                      <DoomsdayClock units={units} spoken={spoken} />
                    </div>
                  </div>
                </div>

                <div className="flex h-[37px] items-center justify-center gap-1.5 px-3">
                  <span className="rh-doomsday-font text-[11px] font-bold uppercase leading-none tracking-[0.18em] text-[#e3f6d5] drop-shadow-[0_1px_6px_rgba(0,0,0,0.8)] sm:text-[12px] lg:text-[13px] xl:text-[14px]">
                    Prepare for Doomsday
                  </span>
                  <span
                    aria-hidden="true"
                    className="text-[0.875rem] leading-none text-[#7bd64a] transition-transform duration-300 group-hover:translate-x-0.5"
                  >
                    →
                  </span>
                </div>
              </article>
            </div>

            {/* Minimized bar — title + clock only */}
            <div
              ref={miniRef}
              aria-hidden={!minimized}
              className={`absolute inset-x-0 top-0 transition-opacity duration-300 ${
                minimized ? "opacity-100" : "pointer-events-none opacity-0"
              }`}
            >
              <button
                type="button"
                onClick={() => setMinimized(false)}
                tabIndex={minimized ? 0 : -1}
                aria-label={`${spoken}. Expand the Doomsday card`}
                className="block w-full rounded-2xl px-3 py-3 text-center"
              >
                <DoomsdayTitle />
                <div className="mt-1.5">
                  <DoomsdayClock units={units} spoken={spoken} />
                </div>
              </button>
            </div>

            {!minimized && (
              <Link
                href="/doomsday"
                aria-label="Prepare for Doomsday — open the watch order"
                className="absolute inset-0 z-10 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
              />
            )}

            {!minimized && (
              <button
                type="button"
                onClick={() => setMinimized(true)}
                aria-label="Minimize the Doomsday promo"
                aria-expanded="true"
                className="absolute right-2 top-2 z-20 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/70 backdrop-blur-md transition hover:bg-black/70 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                <svg
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                </svg>
              </button>
            )}

            {/* Entrance: the artwork itself fades away instead of a black sheet.
                It stays out of the card's ancestry so the glass keeps working. */}
            {sizes && (
              <span
                aria-hidden="true"
                className="rh-doomsday-promo-veil absolute inset-0 z-40 rounded-2xl"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
