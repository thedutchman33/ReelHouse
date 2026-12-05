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
  useMemo,
  useRef,
  useState,
  type AnchorHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import { prefetchApi } from "./lib/api";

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

export function RouterProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<RouterState>(readLocation);
  // Bumped on every navigation so route components remount when only the path
  // changes between two matches of the same pattern (e.g. /movie/1 → /movie/2).
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const sync = () => {
      setState(readLocation());
      setNonce((n) => n + 1);
    };
    window.addEventListener("popstate", sync);
    // The app's own <a href> links (rendered outside the Link shim) must not
    // cause a full reload either.
    return () => window.removeEventListener("popstate", sync);
  }, []);

  const navigate = useCallback(
    (href: string, options?: { replace?: boolean; scroll?: boolean }) => {
      const url = new URL(href, window.location.origin);
      const next = `${url.pathname}${url.search}${url.hash}`;
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (next === current) {
        // Same URL: mimic Next's behaviour of re-rendering without a reload.
        setState(readLocation());
        setNonce((n) => n + 1);
        return;
      }
      window.history[options?.replace ? "replaceState" : "pushState"](null, "", next);
      setState(readLocation());
      setNonce((n) => n + 1);
      if (options?.scroll !== false) {
        // The app relies on route-level scroll reset (Next did this itself).
        window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
      }
    },
    []
  );

  const back = useCallback(() => window.history.back(), []);

  // Next prefetched RSC payloads; here the equivalent is warming the data the
  // route will need. The route table registers a loader per pattern, and this
  // simply asks the browser for the JSON the page will fetch anyway.
  const prefetch = useCallback((href: string) => {
    const url = new URL(href, window.location.origin);
    const link = document.createElement("link");
    link.rel = "prefetch";
    link.as = "fetch";
    link.href = url.pathname + url.search;
    link.crossOrigin = "anonymous";
    document.head.appendChild(link);
  }, []);

  const value = useMemo<RouterContextValue>(
    () => ({ ...state, navigationKey: nonce, navigate, back, prefetch }),
    [state, nonce, navigate, back, prefetch]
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
/** The JSON endpoint for a two-segment detail URL, or null. */
function mediaApiPath(href: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const url = new URL(href, window.location.origin);
    if (url.origin !== window.location.origin) return null;
    const match = /^\/(movie|tv|anime)\/([^/?#]+)\/?$/.exec(url.pathname);
    return match
      ? `/api/media/${match[1]}/${decodeURIComponent(match[2])}`
      : null;
  } catch {
    return null;
  }
}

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
  const dataPrefetchTimer = useRef<number | null>(null);

  const cancelDataPrefetch = useCallback(() => {
    if (dataPrefetchTimer.current !== null) {
      window.clearTimeout(dataPrefetchTimer.current);
      dataPrefetchTimer.current = null;
    }
  }, []);

  const warmDetailData = useCallback(
    (delay = 120) => {
      const path = mediaApiPath(href);
      if (!path) return;
      cancelDataPrefetch();
      dataPrefetchTimer.current = window.setTimeout(() => {
        dataPrefetchTimer.current = null;
        prefetchApi(path);
      }, delay);
    },
    [href, cancelDataPrefetch]
  );

  useEffect(() => () => cancelDataPrefetch(), [cancelDataPrefetch]);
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
        warmDetailData();
      }}
      onMouseLeave={(event) => {
        onMouseLeave?.(event);
        cancelDataPrefetch();
      }}
      onFocus={(event) => {
        onFocus?.(event);
        warmDetailData(0);
      }}
      onBlur={(event) => {
        onBlur?.(event);
        cancelDataPrefetch();
      }}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        warmDetailData(0);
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
