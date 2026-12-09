"use client";

import Link from "next/link";
import { useRef } from "react";
import MediaCard from "./MediaCard";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/player/icons";
import type { MediaRow as Row } from "@/types";

// Horizontal content rail — reference anatomy.
//
// The heading, the rail and the arrows all live on the page's one content
// column (the same 1480px column the hero and every other home section use), so
// a row's left edge lines up with the section headers above and below it at any
// window width. The rail still scrolls edge to edge inside that column; arrows
// occupy its gutters on hover and stay inert while hidden so touch devices never
// have invisible buttons over the posters.
export default function MediaRow({
  row,
  eyebrow,
  linkRoot,
  viewAllHref,
}: {
  row: Row;
  eyebrow?: string;
  /** Section-scoped link prefix, e.g. "/anime" — keeps the section context. */
  linkRoot?: string;
  /** Section page for the whole row, shown as a "View all" link in the heading. */
  viewAllHref?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);

  const nudge = (dir: number) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: "smooth" });
  };

  if (!row.items.length) return null;

  return (
    <section className="rh-row group/row relative mb-8">
      <div className="relative w-full">
        <div className="mb-3 px-6 md:px-16">
          {eyebrow && <p className="eyebrow mb-1">{eyebrow}</p>}
          <div className={viewAllHref ? "flex items-end justify-between gap-4" : undefined}>
            <h2 className={`font-sans font-bold text-text ${eyebrow ? "font-display text-3xl uppercase tracking-wide sm:text-4xl" : "text-lg sm:text-xl"}`}>
              {row.title}
            </h2>
            {viewAllHref && (
              <Link
                href={viewAllHref}
                className="group/viewall flex shrink-0 items-center gap-1 pb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-muted transition-colors hover:text-text"
              >
                View all
                <ChevronRightIcon
                  size={14}
                  className="transition-transform duration-200 group-hover/viewall:translate-x-0.5"
                />
              </Link>
            )}
          </div>
        </div>

        <div ref={scroller} className="row-scroll px-6 md:px-16">
          {row.items.map((item, i) =>
            row.ranked ? (
              <div key={item.id} className="flex shrink-0 items-end">
                <span
                  aria-hidden
                  // pb-6 lines the numeral up with the bottom of the POSTER.
                  className="select-none pb-6 font-display text-[5.5rem] leading-[0.8] text-transparent sm:text-[6.5rem]"
                  style={{ WebkitTextStroke: "2px rgb(var(--rh-border))" }}
                >
                  {i + 1}
                </span>
                <div className="-ml-3 w-[120px] sm:w-[150px]">
                  <MediaCard item={item} linkRoot={linkRoot} />
                </div>
              </div>
            ) : (
              <div key={item.id} className="rail-item">
                <MediaCard item={item} linkRoot={linkRoot} />
              </div>
            )
          )}
        </div>

        {/* Edge arrows — revealed on row hover/focus, inset into the rail's
            gutters. Inert while hidden, so on touch (where hover never happens)
            they cannot intercept taps; touch scrolls by swiping. */}
        <button
          type="button"
          onClick={() => nudge(-1)}
          aria-label={`Scroll ${row.title} left`}
          className="hover-reveal absolute bottom-[32%] left-0 top-[32%] z-10 hidden w-9 place-items-center rounded-r-md border border-white/10 bg-bg/80 text-text backdrop-blur-sm transition hover:bg-bg sm:grid"
        >
          <ChevronLeftIcon size={20} />
        </button>
        <button
          type="button"
          onClick={() => nudge(1)}
          aria-label={`Scroll ${row.title} right`}
          className="hover-reveal absolute bottom-[32%] right-0 top-[32%] z-10 hidden w-9 place-items-center rounded-l-md border border-white/10 bg-bg/80 text-text backdrop-blur-sm transition hover:bg-bg sm:grid"
        >
          <ChevronRightIcon size={20} />
        </button>
      </div>
    </section>
  );
}
