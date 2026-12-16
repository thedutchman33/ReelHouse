// ---------------------------------------------------------------------------
// Client-side router.
//
// The Next.js app used file-system routing over the App Router. This is the same
// URL surface, expressed as a small pattern table: no dependency, no nested
// layouts, ~3KB. It has to behave the way the Next router did for the parts the
// UI observes — pathname, search params, push/replace/back, and prefetch — so
// every existing component that calls `usePathname()` or renders a `next/link`
// keeps working untouched.
// ---------------------------------------------------------------------------
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type AnchorHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { prefetchRoute } from "./route-prefetch";

export interface RouterState {
  pathname: string;
  search: string;
  hash: string;
}

interface RouterContextValue extends RouterState {
  /**
   * Changes on every navigation. Route views key on this so navigating from
   * /movie/1 to /movie/2 remounts the page without remounting the app shell.
   */
  navigationKey: number;
  /** True while a navigation transition is waiting for the next route. */
  pending: boolean;
  navigate: (href: string, options?: { replace?: boolean; scroll?: boolean }) => void;
  back: () => void;
  prefetch: (href: string) => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

function readLocation(): RouterState {
  if (typeof window === "undefined") {
    return { pathname: "/", search: "", hash: "" };
  }
  return {
    pathname: window.location.pathname,
    search: window.location.search,
    hash: window.location.hash,
  };
}

function currentLocationHref(): string {
  if (typeof window === "undefined") return "";
  return `${window.location.pathname}${window.location.search}${window.location.hash}`;
}

function stateHref(state: RouterState): string {
  return `${state.pathname}${state.search}${state.hash}`;
}

export function RouterProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<RouterState>(readLocation);
  // Bumped on every navigation so route components remount when only the path
  // changes between two matches of the same pattern (e.g. /movie/1 → /movie/2).
  const [nonce, setNonce] = useState(0);
  const [isPending, startTransition] = useTransition();
  const scrollPositions = useRef(new Map<string, number>());
  const scrollIntent = useRef<
    { type: "top" } | { type: "restore"; y: number } | null
  >(null);

  // The router restores history scroll positions itself after the destination
  // commits, so the browser must not race it with its own restoration.
  useEffect(() => {
    if (!("scrollRestoration" in window.history)) return;
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => {
      window.history.scrollRestoration = previous;
    };
  }, []);

  // Remember where the viewer was on each location for back/forward.
  useEffect(() => {
    const save = () => {
      scrollPositions.current.set(currentLocationHref(), window.scrollY);
    };
    window.addEventListener("scroll", save, { passive: true });
    window.addEventListener("pagehide", save);
    save();
    return () => {
      window.removeEventListener("scroll", save);
      window.removeEventListener("pagehide", save);
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      const href = currentLocationHref();
      scrollIntent.current = {
        type: "restore",
        y: scrollPositions.current.get(href) ?? 0,
      };
      startTransition(() => {
        setState(readLocation());
        setNonce((n) => n + 1);
      });
    };
    window.addEventListener("popstate", sync);
    // The app's own <a href> links (rendered outside the Link shim) must not
    // cause a full reload either.
    return () => window.removeEventListener("popstate", sync);
  }, [startTransition]);

  const navigate = useCallback(
    (href: string, options?: { replace?: boolean; scroll?: boolean }) => {
      const url = new URL(href, window.location.origin);
      const next = `${url.pathname}${url.search}${url.hash}`;
      const current = currentLocationHref();
      if (next === current) {
        // Same URL: mimic Next's behaviour of re-rendering without a reload.
        startTransition(() => {
          setState(readLocation());
          setNonce((n) => n + 1);
        });
        return;
      }
      scrollPositions.current.set(current, window.scrollY);
      window.history[options?.replace ? "replaceState" : "pushState"](null, "", next);
      scrollIntent.current =
        options?.scroll === false ? null : { type: "top" };
      // A transition keeps the current page on screen while the next lazy route
      // (chunk + component) becomes ready, instead of swapping in a fallback.
      startTransition(() => {
        setState(readLocation());
        setNonce((n) => n + 1);
      });
    },
    [startTransition]
  );

  const back = useCallback(() => window.history.back(), []);

  // Warm the route's JS chunk and the JSON it will request. The old
  // <link rel="prefetch" as="fetch"> only downloaded the SPA HTML shell.
  const prefetch = useCallback((href: string) => {
    prefetchRoute(href);
  }, []);

  // Apply the scroll change only after the destination has committed to the
  // DOM, so the page never jumps to the top while the old page is still shown.
  const locationHref = stateHref(state);
  useLayoutEffect(() => {
    const intent = scrollIntent.current;
    if (!intent) return;
    scrollIntent.current = null;
    window.scrollTo({
      top: intent.type === "restore" ? intent.y : 0,
      left: 0,
      behavior: "instant" as ScrollBehavior,
    });
  }, [locationHref, nonce]);

  const value = useMemo<RouterContextValue>(
    () => ({
      ...state,
      navigationKey: nonce,
      pending: isPending,
      navigate,
      back,
      prefetch,
    }),
    [state, nonce, isPending, navigate, back, prefetch]
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

function useRouterContext(): RouterContextValue {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error("Router hooks must be used inside <RouterProvider>");
  return ctx;
}

export function usePathname(): string {
  return useRouterContext().pathname;
}

export function useNavigationKey(): number {
  return useRouterContext().navigationKey;
}

/** Path + search of the committed route, used as the page-transition key. */
export function useLocationKey(): string {
  const { pathname, search } = useRouterContext();
  return `${pathname}${search}`;
}

/** True while a navigation transition is still waiting for the next route. */
export function useNavigationPending(): boolean {
  return useRouterContext().pending;
}

export function useSearchParams(): URLSearchParams {
  const { search } = useRouterContext();
  return useMemo(() => new URLSearchParams(search), [search]);
}

export function useRouter() {
  const { navigate, back, prefetch } = useRouterContext();
  return useMemo(
    () => ({
      push: (href: string, options?: { scroll?: boolean }) =>
        navigate(href, { scroll: options?.scroll }),
      replace: (href: string, options?: { scroll?: boolean }) =>
        navigate(href, { replace: true, scroll: options?.scroll }),
      back,
      forward: () => window.history.forward(),
      refresh: () => window.dispatchEvent(new Event("rh:refresh")),
      prefetch,
    }),
    [navigate, back, prefetch]
  );
}

/** Next's `notFound()` throws to the nearest not-found boundary. */
export function notFound(): never {
  throw Object.assign(new Error("NEXT_NOT_FOUND"), { digest: "NEXT_NOT_FOUND" });
}

export function redirect(href: string): never {
  if (typeof window !== "undefined") window.location.replace(href);
  throw new Error("NEXT_REDIRECT");
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  // `null` is meaningful in next/link: "restore default prefetch behaviour".
  prefetch?: boolean | null;
  replace?: boolean;
  scroll?: boolean;
  /** next/link forwards a ref to the anchor; Navbar measures its items.**/
  ref?: Ref<HTMLAnchorElement>;
};

/**
 * Drop-in `next/link`.
 *
 * Renders a real <a href> (so middle-click, "open in new tab", crawlers and
 * no-JS all behave), and upgrades plain left-clicks to client-side navigation.
 * Modified clicks and external URLs are deliberately left to the browser.
 */
export function Link({
  href,
  prefetch,
  replace,
  scroll,
  onClick,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
  onPointerDown,
  target,
  ref,
  ...rest
}: LinkProps) {
  const { navigate, prefetch: warm } = useRouterContext();
  const prefetchTimer = useRef<number | null>(null);

  const cancelPrefetch = useCallback(() => {
    if (prefetchTimer.current !== null) {
      window.clearTimeout(prefetchTimer.current);
      prefetchTimer.current = null;
    }
  }, []);

  // Warm the destination's JS chunk and JSON after a short hover, and at once
  // on keyboard focus or touch/pointer down. Replaces the old detail-only
  // /api/media prefetch.
  const warmRoute = useCallback(
    (delay = 120) => {
      cancelPrefetch();
      if (delay <= 0) {
        warm(href);
        return;
      }
      prefetchTimer.current = window.setTimeout(() => {
        prefetchTimer.current = null;
        warm(href);
      }, delay);
    },
    [href, warm, cancelPrefetch]
  );

  useEffect(() => () => cancelPrefetch(), [cancelPrefetch]);
  useEffect(() => {
    if (prefetch) warm(href);
  }, [prefetch, href, warm]);

  return (
    <a
      href={href}
      ref={ref}
      target={target}
      onMouseEnter={(event) => {
        onMouseEnter?.(event);
        warmRoute();
      }}
      onMouseLeave={(event) => {
        onMouseLeave?.(event);
        cancelPrefetch();
      }}
      onFocus={(event) => {
        onFocus?.(event);
        warmRoute(0);
      }}
      onBlur={(event) => {
        onBlur?.(event);
        cancelPrefetch();
      }}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        warmRoute(0);
      }}
      onClick={(event) => {
        onClick?.(event);
        if (event.defaultPrevented) return;
        if (event.button !== 0) return;
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        if (target && target !== "_self") return;
        const url = new URL(href, window.location.origin);
        if (url.origin !== window.location.origin) return;
        event.preventDefault();
        navigate(href, { replace, scroll });
      }}
      {...rest}
    />
  );
}
