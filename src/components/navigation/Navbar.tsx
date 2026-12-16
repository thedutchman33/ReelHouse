"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Logo from "@/components/brand/Logo";
import AuthStatus from "@/components/auth/AuthStatus";
import TrackingBell from "@/components/notifications/TrackingBell";
import {
  BookmarkIcon,
  ClapperboardIcon,
  FilmIcon,
  GameShapesIcon,
  HomeIcon,
  SparklesIcon,
  ToriiIcon,
  TvIcon,
} from "@/components/library/icons";
import { SearchIcon } from "@/components/player/icons";
import { RevibeMark } from "@/components/revibe/RevibeMark";
import SearchOverlay from "@/components/search/SearchOverlay";
import F1SectionNav from "@/components/f1/F1SectionNav";
import CricketSectionNav from "@/components/cricket/CricketSectionNav";
import { useLiveWindows } from "@/components/live/use-live-windows";
import { windowIsLive } from "@/lib/live-windows";
import {
  ChristmasLightsGate,
  ChristmasNavSnowGate,
  ChristmasSantaHatGate,
  ChristmasSnowfallGate,
  useChristmasActive,
} from "@/components/christmas/ChristmasGate";

// ---------------------------------------------------------------------------
// Primary navigation — reference navbar replica.
//
// A fixed, floating rounded bar inset from the viewport edges; page content
// (and the home hero) slides beneath it via the --rh-nav-h offset. The primary
// destinations are icon controls: white line icons for the catalogue, the
// official F1 and BCCI marks for those sections, and a controller for Games.
// Desktop mirrors Moctale's primary nav motion: destinations rest as icon-only
// controls, the active/hovered destination opens its label inline, and one
// red underline glides beneath the open item. The mobile row keeps the
// compact labels-under-icons treatment. The right side carries the bare icon
// treatment for search, trailers, What's New, calendar and account.
//
// Layout is two-tier below `xl` (brand + utility icons on top, the destination
// row underneath) and a single row from `xl` up.
// ---------------------------------------------------------------------------

type NavIcon =
  | "home"
  | "movies"
  | "series"
  | "anime"
  | "f1"
  | "cricket"
  | "games"
  | "revibe"
  | "list";

interface NavLink {
  href: string;
  label: string;
  icon: NavIcon;
  /** Section colour: F1 red, cricket blue, games yellow. */
  tone?: "f1" | "cricket" | "games";
  /** Which live window stamps a blinking LIVE above this label. */
  live?: "f1" | "cricket";
  /** Detail routes belong to their section, so /movie/603 lights up "Movies". */
  match?: (pathname: string) => boolean;
  /** Opt this link out of route prefetching. */
  prefetch?: false;
}

interface LiveFlags {
  f1: boolean;
  cricket: boolean;
}

const LINKS: NavLink[] = [
  { href: "/", label: "Home", icon: "home", match: (p) => p === "/" },
  {
    href: "/movies",
    label: "Movies",
    icon: "movies",
    match: (p) => p === "/movies" || p.startsWith("/movie/"),
  },
  {
    href: "/tv-shows",
    label: "Series",
    icon: "series",
    match: (p) => p === "/tv-shows" || p.startsWith("/tv/"),
  },
  {
    href: "/anime",
    label: "Anime",
    icon: "anime",
    match: (p) => p === "/anime" || p.startsWith("/anime/"),
  },
  // Formula 1 is the one route that must not be prefetched. Its page CSS
  // declares the whole Formula 1 family (Regular/Italic/Bold/Black), and
  // prefetching the route makes the client router insert that CSS — which
  // eagerly downloads the three faces the nav does not use. Measured cost of
  // that prefetch on the home page: ~83KB of fonts and 3 requests competing
  // with the hero artwork, for a section most visitors never open. The route
  // is ISR-cached, so a real click is still cheap.
  {
    href: "/f1",
    label: "Formula 1",
    icon: "f1",
    tone: "f1",
    live: "f1",
    prefetch: false,
    match: (p) => p === "/f1" || p.startsWith("/f1/"),
  },
  {
    href: "/cricket",
    label: "Cricket",
    icon: "cricket",
    tone: "cricket",
    live: "cricket",
    match: (p) => p === "/cricket" || p.startsWith("/cricket/"),
  },
  {
    href: "/games",
    label: "Games",
    icon: "games",
    tone: "games",
    match: (p) => p === "/games" || p.startsWith("/games/"),
  },
  { href: "/my-list", label: "My List", icon: "list" },
  // Revibe (music app) sits after My List; its mark is the equalizer-bar app
  // icon, drawn in the navbar's white icon colour.
  { href: "/revibe", label: "ReVibe", icon: "revibe" },
];

// Section tints, legible on the dark bar; hover brightens one step.
const TONE_TEXT: Record<NonNullable<NavLink["tone"]>, string> = {
  f1: "text-[#f87171] hover:text-[#fca5a5]",
  cricket: "text-[#60a5fa] hover:text-[#93c5fd]",
  games: "text-[#facc15] hover:text-[#fde047]",
};

// Six icon controls share the phone bar with the logo now. They step down to
// 32px below 360px, 36px on small phones, and settle at 40px from `sm` up.
// The logo stays at its compact height until 380px, where the icon group and
// the wordmark both still fit inside the 320px-safe phone geometry.
// On phones the same control is 44px (its own class in globals.css, so the
// Tailwind size utilities below still decide tablet and desktop exactly as
// before). Only the three secondary destinations are hidden at that size and
// move into the bottom bar's More sheet.
const NAV_ICON_CONTROL =
  "rh-nav-icon grid h-8 w-8 shrink-0 place-items-center rounded-lg transition min-[360px]:h-9 min-[360px]:w-9 sm:h-10 sm:w-10";

function CalendarIcon({ size = 21 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18" />
      <path d="M8 3v4M16 3v4" />
    </svg>
  );
}

function isActive(link: NavLink, pathname: string): boolean {
  if (link.match) return link.match(pathname);
  return pathname === link.href || pathname.startsWith(`${link.href}/`);
}

// Primary destination icons: a touch larger and heavier than the utility
// icons on the right so the left group reads as the main navigation.
const PRIMARY_ICON_SIZE = 23;
const PRIMARY_ICON_STROKE = 2.5;

function NavGlyph({ icon }: { icon: NavIcon }) {
  switch (icon) {
    case "f1":
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/f1/brand/f1-logo.svg"
          alt=""
          draggable={false}
          className="h-auto w-[33px]"
        />
      );
    case "cricket":
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/cricket/brand/bcci-logo.svg"
          alt=""
          draggable={false}
          className="h-[24px] w-[24px]"
        />
      );
    case "home":
      return <HomeIcon size={PRIMARY_ICON_SIZE} strokeWidth={PRIMARY_ICON_STROKE} />;
    case "movies":
      return <FilmIcon size={PRIMARY_ICON_SIZE} strokeWidth={PRIMARY_ICON_STROKE} />;
    case "series":
      return <TvIcon size={PRIMARY_ICON_SIZE} strokeWidth={PRIMARY_ICON_STROKE} />;
    case "anime":
      return <ToriiIcon size={PRIMARY_ICON_SIZE} strokeWidth={PRIMARY_ICON_STROKE} />;
    case "games":
      return <GameShapesIcon size={PRIMARY_ICON_SIZE} strokeWidth={PRIMARY_ICON_STROKE} />;
    case "list":
      return <BookmarkIcon size={PRIMARY_ICON_SIZE} strokeWidth={PRIMARY_ICON_STROKE} />;
    case "revibe":
      // Filled mark, so it keeps the row's white tint via currentColor.
      return <RevibeMark size={PRIMARY_ICON_SIZE} />;
  }
}

function DesktopNavLinks({
  pathname,
  live,
  className = "",
}: {
  pathname: string;
  live: LiveFlags;
  className?: string;
}) {
  const navRef = useRef<HTMLElement>(null);
  const underlineRef = useRef<HTMLSpanElement>(null);
  const itemRefs = useRef(new Map<string, HTMLAnchorElement>());
  const previousLayout = useRef<
    Map<string, { left: number; width: number }> | null
  >(null);
  const [hoveredHref, setHoveredHref] = useState<string | null>(null);
  const [focusedHref, setFocusedHref] = useState<string | null>(null);
  const [measured, setMeasured] = useState(false);

  const activeLink = LINKS.find((link) => isActive(link, pathname)) ?? null;
  const revealedHref =
    hoveredHref ?? focusedHref ?? activeLink?.href ?? null;

  const positionUnderline = () => {
    const nav = navRef.current;
    const underline = underlineRef.current;
    if (!nav || !underline) return;

    const target = revealedHref
      ? itemRefs.current.get(revealedHref)
      : undefined;
    if (!target) {
      underline.style.opacity = "0";
      return;
    }

    underline.style.setProperty(
      "--nav-underline-x",
      `${target.offsetLeft}px`
    );
    underline.style.setProperty(
      "--nav-underline-w",
      `${target.offsetWidth}px`
    );
    underline.style.opacity = "1";
  };

  // Layout effect, not effect: measure the final label-open geometry before
  // the browser paints, then FLIP the icon row while the shared underline
  // transitions to its new item. offsetLeft/offsetWidth intentionally ignore
  // an in-flight FLIP transform, so rapid hover changes stay accurate.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;

    const nextLayout = new Map<string, { left: number; width: number }>();
    for (const [href, element] of itemRefs.current) {
      nextLayout.set(href, {
        left: element.offsetLeft,
        width: element.offsetWidth,
      });
    }

    const previous = previousLayout.current;
    if (previous && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const [href, element] of itemRefs.current) {
        const before = previous.get(href);
        const after = nextLayout.get(href);
        if (!before || !after) continue;
        const delta = before.left - after.left;
        if (Math.abs(delta) < 0.5 || typeof element.animate !== "function") {
          continue;
        }
        element.animate(
          [
            { transform: `translateX(${delta}px)` },
            { transform: "translateX(0)" },
          ],
          {
            duration: 320,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          }
        );
      }
    }
    previousLayout.current = nextLayout;

    positionUnderline();
    if (!measured) setMeasured(true);
  }, [revealedHref, pathname, measured]);

  // Fonts and viewport changes move the label widths without a hover event.
  useEffect(() => {
    let cancelled = false;
    const reposition = () => {
      if (cancelled) return;
      positionUnderline();
    };
    window.addEventListener("resize", reposition);
    void document.fonts?.ready.then(reposition);
    return () => {
      cancelled = true;
      window.removeEventListener("resize", reposition);
    };
  }, [revealedHref]);

  return (
    <nav
      ref={navRef}
      aria-label="Primary"
      className={`relative ${className}`}
      onBlur={(event) => {
        const next = event.relatedTarget;
        if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
          setFocusedHref(null);
        }
      }}
      onPointerLeave={() => setHoveredHref(null)}
    >
      <span
        ref={underlineRef}
        aria-hidden="true"
        className="nav-underline pointer-events-none absolute bottom-0 left-0 z-0 h-[2px] rounded-full bg-[#e11d2a] opacity-0 shadow-[0_0_12px_rgba(225,29,42,0.65)]"
        data-ready={measured ? "true" : "false"}
        style={{
          left: "var(--nav-underline-x, 0px)",
          width: "var(--nav-underline-w, 0px)",
        }}
      />

      {LINKS.map((link) => {
        const active = isActive(link, pathname);
        const open = revealedHref === link.href;
        const isLive = link.live ? live[link.live] : false;
        const iconColour =
          link.icon === "games"
            ? "text-[#facc15] group-hover:text-[#fde047]"
            : open
              ? "text-white"
              : "text-white/85 group-hover:text-white";

        return (
          <Link
            key={link.href}
            ref={(element) => {
              if (element) itemRefs.current.set(link.href, element);
              else itemRefs.current.delete(link.href);
            }}
            href={link.href}
            prefetch={link.prefetch}
            aria-label={isLive ? `${link.label} — live now` : link.label}
            aria-current={active ? "page" : undefined}
            className={`group relative z-[1] flex h-12 shrink-0 items-center rounded-lg px-2.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#8b5cf6]/60 ${
              open ? "text-white" : "text-white/85 hover:text-white"
            }`}
            onFocus={() => setFocusedHref(link.href)}
            onPointerEnter={() => setHoveredHref(link.href)}
          >
            <span
              className={`relative grid h-8 w-8 shrink-0 place-items-center transition-colors ${iconColour}`}
            >
              <NavGlyph icon={link.icon} />
              {isLive && (
                <span
                  aria-hidden="true"
                  className="live-blink absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-[#ff3b30] shadow-[0_0_6px_#ff3b30]"
                />
              )}
            </span>
            <span
              aria-hidden="true"
              className={`block origin-left overflow-hidden whitespace-nowrap text-[13px] font-semibold leading-none tracking-[-0.01em] transition-[opacity,transform] duration-250 ease-out motion-reduce:transition-none ${
                open
                  ? "max-w-[120px] scale-x-100 opacity-100"
                  : "max-w-0 scale-x-0 opacity-0"
              }`}
            >
              <span className="pl-2">{link.label}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function NavLinks({
  pathname,
  live,
  className = "",
}: {
  pathname: string;
  live: LiveFlags;
  className?: string;
}) {
  return (
    <nav className={className} aria-label="Primary">
      {LINKS.map((link) => {
        const active = isActive(link, pathname);
        const isLive = link.live ? live[link.live] : false;
        const iconColour =
          link.icon === "games"
            ? "text-[#facc15] group-hover:text-[#fde047]"
            : active
              ? "text-white"
              : "text-white/85 group-hover:text-white";
        const labelColour = active
          ? "text-white"
          : link.tone
            ? TONE_TEXT[link.tone]
            : "text-white/70 group-hover:text-white/90";
        return (
          <Link
            key={link.href}
            href={link.href}
            prefetch={link.prefetch}
            aria-label={
              isLive ? `${link.label} — live now` : link.label
            }
            aria-current={active ? "page" : undefined}
            className={`group relative flex h-12 min-w-[48px] shrink-0 flex-col items-center justify-center gap-1 rounded-xl px-2 transition-colors xl:min-w-[58px] xl:px-1.5 ${
              active ? "bg-transparent" : "hover:bg-white/[0.035]"
            }`}
          >
            <span
              className={`relative grid h-8 w-8 place-items-center rounded-[10px] transition-colors ${iconColour} ${
                active
                  ? "bg-white/[0.13] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                  : "group-hover:bg-white/[0.07]"
              }`}
            >
              <NavGlyph icon={link.icon} />
              {isLive && (
                <span
                  aria-hidden="true"
                  className="live-blink absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-[#ff3b30] shadow-[0_0_6px_#ff3b30]"
                />
              )}
            </span>
            <span
              className={`max-w-[76px] truncate text-[10px] font-semibold leading-none tracking-[0.01em] ${labelColour}`}
            >
              {link.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

export default function Navbar({

}: {
}) {
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const christmas = useChristmasActive();
  const pathname = usePathname();
  const router = useRouter();
  // Destinations already asked for; the idle prefetch must never repeat one.
  const prefetchedHrefs = useRef(new Set<string>());
  const { feed, now } = useLiveWindows();
  const live: LiveFlags = {
    f1: Boolean(feed.f1 && now && windowIsLive(feed.f1, now)),
    cricket: Boolean(feed.cricket && now && windowIsLive(feed.cricket, now)),
  };

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Prefetch the section destinations once the page is idle.
  //
  // Every link above opts out of Next's viewport prefetch (prefetch={false}) so
  // a first paint is not followed by 39 competing RSC requests, which is the
  // right call for the rows of posters — but it also means a navbar tap used to
  // start from zero: the router had to fetch the payload, then render, which is
  // exactly the ~1s pause a tap had. This runs after the page is interactive
  // (requestIdleCallback), once per destination, so the bar's own targets are
  // already in the client router cache by the time anyone reaches for them.
  // /f1 stays out (see its prefetch:false note — prefetching it pulls its
  // unused font faces), and the current route is skipped.
  useEffect(() => {
    const targets = LINKS.filter(
      (link) => link.prefetch !== false && link.href !== pathname
    ).map((link) => link.href);
    if (targets.length === 0) return;

    let cancelled = false;
    const run = () => {
      if (cancelled) return;
      for (const href of targets) {
        if (prefetchedHrefs.current.has(href)) continue;
        prefetchedHrefs.current.add(href);
        router.prefetch(href);
      }
    };

    const canIdle = typeof window.requestIdleCallback === "function";
    const handle = canIdle
      ? window.requestIdleCallback(run, { timeout: 2500 })
      : window.setTimeout(run, 1200);

    return () => {
      cancelled = true;
      if (canIdle) window.cancelIdleCallback(handle);
      else window.clearTimeout(handle);
    };
  }, [router, pathname]);

  // "/" opens the search overlay from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable;
      if (e.key === "/" && !typing) {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // The watch route is a standalone player page (reference pattern): a floating
  // Back chip instead of the site navbar. /revibe brings its own sticky header
  // to match its landing-page design, so the site bar stays out of the way
  // there too (the route is still reached from the Revibe nav item).
  const onWatch = pathname.startsWith("/watch");
  const onRevibe = pathname.startsWith("/revibe");
  if (onWatch || onRevibe) {
    return (
      <>
        {!onWatch && <ChristmasSnowfallGate />}
        <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
      </>
    );
  }

  const onF1 = pathname === "/f1" || pathname.startsWith("/f1/");
  const onCricket = pathname === "/cricket" || pathname.startsWith("/cricket/");

  return (
    <>
      <header
        className="fixed inset-x-0 top-0 z-50 pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] pt-[calc(0.75rem_+_env(safe-area-inset-top))] sm:px-8 sm:pt-[calc(0.75rem_+_env(safe-area-inset-top))] lg:px-11"
      >
        <div
          ref={barRef}
          className={`rh-glass relative z-10 mx-auto max-w-[1920px] rounded-xl border transition-all duration-300 ${
            scrolled
              ? "border-white/10 bg-[rgb(12_13_14/0.72)] shadow-[0_8px_32px_rgba(0,0,0,0.4)] backdrop-blur-xl backdrop-saturate-150"
              : "border-white/[0.06] bg-[rgb(12_13_14/0.65)] backdrop-blur-xl backdrop-saturate-150"
          }`}
        >
          <ChristmasNavSnowGate />
          <div className="flex h-12 items-center gap-2 px-2 sm:gap-4 sm:px-5">
            <span className="relative inline-flex shrink-0">
              <span className={`inline-flex ${christmas ? "cx-logo-glow" : ""}`}>
                <Logo className="shrink-0 [&_img]:h-7 min-[380px]:[&_img]:h-8 sm:[&_img]:h-10" />
              </span>
              <ChristmasSantaHatGate />
            </span>

            <DesktopNavLinks
              pathname={pathname}
              live={live}
              className="rh-nav-desktop ml-3 hidden items-center gap-2 xl:flex xl:gap-2.5"
            />

            <div className="ml-auto flex shrink-0 items-center gap-0 min-[360px]:gap-0.5 sm:gap-1.5">
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Search"
                className={`${NAV_ICON_CONTROL} text-white/80 hover:bg-white/5 hover:text-white`}
              >
                <SearchIcon size={21} />
              </button>
              <Link
                href="/trailers"
                aria-label="Trailers"
                title="Trailers"
                aria-current={
                  pathname === "/trailers" || pathname.startsWith("/trailers/")
                    ? "page"
                    : undefined
                }
                className={`rh-nav-optional ${NAV_ICON_CONTROL} ${
                  pathname === "/trailers" || pathname.startsWith("/trailers/")
                    ? "bg-white/10 text-white"
                    : "text-white/80 hover:bg-white/5 hover:text-white"
                }`}
              >
                <ClapperboardIcon size={20} />
              </Link>
              <Link
                href="/whats-new"
                aria-label="What's New"
                title="What's New"
                aria-current={
                  pathname === "/whats-new"
                    ? "page"
                    : undefined
                }
                className={`rh-nav-optional ${NAV_ICON_CONTROL} ${
                  pathname === "/whats-new"
                    ? "bg-white/10 text-white"
                    : "text-white/80 hover:bg-white/5 hover:text-white"
                }`}
              >
                <SparklesIcon size={20} />
              </Link>
              <Link
                href="/calendar"
                aria-label="Calendar"
                title="Calendar"
                aria-current={pathname.startsWith("/calendar") ? "page" : undefined}
                className={`rh-nav-optional ${NAV_ICON_CONTROL} ${
                  pathname.startsWith("/calendar")
                    ? "bg-white/10 text-white"
                    : "text-white/80 hover:bg-white/5 hover:text-white"
                }`}
              >
                <CalendarIcon size={21} />
              </Link>
              <TrackingBell />
              <AuthStatus />
            </div>
          </div>

          {/* Mobile link row — scrolls horizontally instead of wrapping or clipping. */}
          <NavLinks
            pathname={pathname}
            live={live}
            className="rh-nav-links no-scrollbar flex items-center gap-1.5 overflow-x-auto px-3 pb-2.5 xl:hidden"
          />
        </div>

        {/* Section jump bars, docked under the main bar's right edge. */}
        {onF1 && (
          <div className="relative z-0 mx-auto mt-1.5 flex max-w-[1920px] justify-end">
            <F1SectionNav />
          </div>
        )}
        {onCricket && (
          <div className="relative z-0 mx-auto mt-1.5 flex max-w-[1920px] justify-end">
            <CricketSectionNav />
          </div>
        )}
      </header>

      <ChristmasLightsGate barRef={barRef} />
      <ChristmasSnowfallGate />
      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
      <MobileTabBar pathname={pathname} onSearch={() => setSearchOpen(true)} live={live} />
    </>
  );
}

// ---------------------------------------------------------------------------
// Phone navigation: a fixed bottom tab bar under the thumb.
//
// It replaces the 9-destination scrolling row on phones and on coarse-pointer
// portrait tablets. The top bar keeps the logo plus search, the bell and the
// account; the six primary destinations live here, while ReVibe / Trailers /
// What's New / Calendar / Games move into More. Landscape tablets, fine-pointer
// tablets and desktop keep the previous navbar: the bar is only shown for
// phones and portrait touch tablets (see .rh-nav-tabs in globals.css).
// ---------------------------------------------------------------------------

type TabIcon = "home" | "movies" | "series" | "anime" | "f1" | "cricket";

const PHONE_TABS: {
  href: string;
  label: string;
  /** Narrow-phone label, when the full one would clip below 380px. */
  shortLabel?: string;
  icon: TabIcon;
  /** Detail routes belong to their section, so /movie/603 lights up Movies. */
  match?: (pathname: string) => boolean;
}[] = [
  { href: "/", label: "Home", icon: "home", match: (p) => p === "/" },
  {
    href: "/movies",
    label: "Movies",
    icon: "movies",
    match: (p) => p === "/movies" || p.startsWith("/movie/"),
  },
  {
    href: "/tv-shows",
    label: "TV Shows",
    shortLabel: "Shows",
    icon: "series",
    match: (p) => p === "/tv-shows" || p.startsWith("/tv/"),
  },
  {
    href: "/anime",
    label: "Anime",
    icon: "anime",
    match: (p) => p === "/anime" || p.startsWith("/anime/"),
  },
  { href: "/f1", label: "F1", icon: "f1", match: (p) => p.startsWith("/f1") },
  {
    href: "/cricket",
    label: "Cricket",
    icon: "cricket",
    match: (p) => p.startsWith("/cricket"),
  },
];

const PHONE_MORE: { href: string; label: string; hint: string }[] = [
  { href: "/my-list", label: "My List", hint: "Saved titles & collections" },
  { href: "/games", label: "Games", hint: "Play in your browser" },
  { href: "/revibe", label: "ReVibe", hint: "Music player" },
  { href: "/trailers", label: "Trailers", hint: "Latest trailers" },
  { href: "/whats-new", label: "What's New", hint: "The platform feed" },
  { href: "/calendar", label: "Calendar", hint: "Release dates" },
];

function TabGlyph({ icon }: { icon: TabIcon }) {
  switch (icon) {
    case "home":
      return <HomeIcon size={24} strokeWidth={2.5} />;
    case "movies":
      return <FilmIcon size={24} strokeWidth={2.5} />;
    case "series":
      return <TvIcon size={24} strokeWidth={2.5} />;
    case "anime":
      return <ToriiIcon size={24} strokeWidth={2.5} />;
    case "f1":
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/f1/brand/f1-logo.svg" alt="" draggable={false} className="h-auto w-[28px]" />
      );
    case "cricket":
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/cricket/brand/bcci-logo.svg"
          alt=""
          draggable={false}
          className="h-[23px] w-[23px]"
        />
      );
  }
}

function MoreGlyph() {
  return (
    <svg width={24} height={24} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  );
}

function MobileTabBar({
  pathname,
  onSearch,
  live,
}: {
  pathname: string;
  onSearch: () => void;
  live: LiveFlags;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreActive = PHONE_MORE.some((link) => pathname.startsWith(link.href));

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMoreOpen(false);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  return (
    <>
      <nav
        aria-label="Primary"
        className="rh-nav-tabs fixed inset-x-0 bottom-0 z-40 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-8"
      >
        <div className="rh-glass mx-auto w-full max-w-[680px] overflow-hidden rounded-xl border border-white/10 bg-[rgb(12_13_14/0.72)] shadow-[0_-8px_32px_rgba(0,0,0,0.45)] backdrop-blur-xl backdrop-saturate-150">
          <div className="grid grid-cols-7 items-stretch px-1.5">
          {PHONE_TABS.map((tab) => {
            const active = tab.match
              ? tab.match(pathname)
              : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            const isLive =
              (tab.href === "/f1" && live.f1) || (tab.href === "/cricket" && live.cricket);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-label={isLive ? `${tab.label} — live now` : tab.label}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-h-[64px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-lg px-0.5 pt-0.5 transition-colors ${
                  active ? "text-white" : "text-white/70 hover:text-white"
                }`}
              >
                <span
                  className={`relative grid h-8 w-10 place-items-center rounded-full transition-colors ${
                    active
                      ? "bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                      : "text-white/80"
                  }`}
                >
                  <TabGlyph icon={tab.icon} />
                  {isLive && (
                    <span
                      aria-hidden="true"
                      className="live-blink absolute right-0.5 top-0 h-1.5 w-1.5 rounded-full bg-[#ff3b30] shadow-[0_0_6px_#ff3b30]"
                    />
                  )}
                </span>
                <span className="w-full truncate text-center text-[9.5px] font-bold leading-none tracking-[-0.01em] min-[380px]:text-[10px]">
                  {tab.shortLabel ? (
                    <>
                      <span className="min-[380px]:hidden">{tab.shortLabel}</span>
                      <span className="hidden min-[380px]:inline">{tab.label}</span>
                    </>
                  ) : (
                    tab.label
                  )}
                </span>
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 h-[3px] w-8 rounded-full bg-[#e11d2a] shadow-[0_0_12px_rgba(225,29,42,0.8)]"
                  />
                )}
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            aria-label="More destinations"
            className={`relative flex min-h-[64px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-lg px-0.5 pt-0.5 transition-colors ${
              moreActive || moreOpen ? "text-white" : "text-white/70 hover:text-white"
            }`}
          >
            <span
              className={`grid h-8 w-10 place-items-center rounded-full transition-colors ${
                moreActive || moreOpen
                  ? "bg-white/15 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                  : "text-white/80"
              }`}
            >
              <MoreGlyph />
            </span>
            <span className="w-full truncate text-center text-[9.5px] font-bold leading-none tracking-[-0.01em] min-[380px]:text-[10px]">
              More
            </span>
            {(moreActive || moreOpen) && (
              <span
                aria-hidden="true"
                className="absolute top-0 h-[3px] w-8 rounded-full bg-[#e11d2a] shadow-[0_0_12px_rgba(225,29,42,0.8)]"
              />
            )}
          </button>
          </div>
        </div>
      </nav>

      {moreOpen && (
        <div className="fixed inset-0 z-[55]" role="dialog" aria-modal="true" aria-label="More destinations">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMoreOpen(false)}
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
          />
          <div
            className="rh-modal absolute inset-x-0 bottom-0 mx-auto max-w-2xl rounded-t-2xl border-t border-white/10 bg-[#101112] px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-2 shadow-[0_-24px_60px_rgba(0,0,0,0.6)]"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="grid grid-cols-2 gap-2">
              {PHONE_MORE.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMoreOpen(false)}
                  className="flex min-h-[56px] flex-col justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 transition active:bg-white/[0.08]"
                >
                  <span className="text-sm font-semibold text-text">{link.label}</span>
                  <span className="mt-0.5 text-[11px] text-muted">{link.hint}</span>
                </Link>
              ))}
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onSearch();
                }}
                className="flex min-h-[56px] flex-col justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-left transition active:bg-white/[0.08]"
              >
                <span className="text-sm font-semibold text-text">Search</span>
                <span className="mt-0.5 text-[11px] text-muted">Movies & TV shows</span>
              </button>
            </div>
            <button
              type="button"
              onClick={() => setMoreOpen(false)}
              className="mt-3 h-11 w-full rounded-xl border border-white/10 bg-white/[0.05] text-sm font-semibold text-text"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
}
