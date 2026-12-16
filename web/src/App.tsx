import { Suspense, lazy, useEffect, useState } from "react";
import AuthProvider from "@/components/auth/AuthProvider";
import BootSplash from "@/components/common/BootSplash";
import PageLoader from "@/components/common/PageLoader";
import ResourceHints from "@/components/common/ResourceHints";
import LibrarySync from "@/components/auth/LibrarySync";
import DisplaySettings from "@/components/system/DisplaySettings";
import Navbar from "@/components/navigation/Navbar";
import ToastHost from "@/components/common/ToastHost";
import Footer from "@/components/common/Footer";
import {
  RouterProvider,
  useLocationKey,
  useNavigationPending,
  usePathname,
} from "./router";
import { routeLoaders } from "./route-loaders";
import { matchRoute } from "./routes";
import { titleForRoute, usePageTitle } from "./lib/page-title";

// Route-level code splitting. The four catalog groups share one browse chunk
// so a visit to /games never downloads the filters, and the home page never
// downloads the cricket dashboard.
//
// Every loader also lives in route-loaders.ts: route-prefetch.ts invokes the
// same import on hover/focus/idle, so the chunk is already loaded on click.
const catalog = {
  Home: lazy(() => routeLoaders.home().then((m) => ({ default: m.HomePage }))),
  Movies: lazy(() => routeLoaders.browse().then((m) => ({ default: m.MoviesPage }))),
  TvShows: lazy(() => routeLoaders.browse().then((m) => ({ default: m.TvShowsPage }))),
  Anime: lazy(() => routeLoaders.browse().then((m) => ({ default: m.AnimePage }))),
  Browse: lazy(() => routeLoaders.browse().then((m) => ({ default: m.BrowsePage }))),
  Search: lazy(() => routeLoaders.search().then((m) => ({ default: m.SearchPage }))),
  Detail: lazy(() => routeLoaders.detail().then((m) => ({ default: m.DetailPage }))),
  Watch: lazy(() => routeLoaders.watch().then((m) => ({ default: m.WatchPage }))),
  Trailers: lazy(() => routeLoaders.trailers().then((m) => ({ default: m.TrailerFeedPage }))),
};

const sections = {
  // Cricket and ReVibe carry route-only stylesheets, so they own their modules.
  Cricket: lazy(() => routeLoaders.cricket().then((m) => ({ default: m.CricketPage }))),
  F1: lazy(() => routeLoaders.f1().then((m) => ({ default: m.F1Page }))),
  Games: lazy(() => routeLoaders.games().then((m) => ({ default: m.GamesPage }))),
  Revibe: lazy(() => routeLoaders.revibe().then((m) => ({ default: m.RevibeRoute }))),
  WhatsNew: lazy(() => routeLoaders.whatsNew().then((m) => ({ default: m.WhatsNewPage }))),
  Notifications: lazy(() =>
    routeLoaders.notifications().then((m) => ({ default: m.NotificationsRoute }))
  ),
  Settings: lazy(() => routeLoaders.settings().then((m) => ({ default: m.SettingsPage }))),
  MyList: lazy(() => routeLoaders.myList().then((m) => ({ default: m.MyListPage }))),
  Calendar: lazy(() => routeLoaders.calendar().then((m) => ({ default: m.CalendarPage }))),
  Ott: lazy(() => routeLoaders.ott().then((m) => ({ default: m.OttIndexPage }))),
  OttCatalog: lazy(() => routeLoaders.ott().then((m) => ({ default: m.OttCatalogPage }))),
  WatchLive: lazy(() => routeLoaders.watchLive().then((m) => ({ default: m.WatchLivePage }))),
};

const misc = {
  Static: lazy(() => routeLoaders.misc().then((m) => ({ default: m.StaticPage }))),
  Auth: lazy(() => routeLoaders.misc().then((m) => ({ default: m.AuthPage }))),
  NotFound: lazy(() => routeLoaders.misc().then((m) => ({ default: m.NotFoundPage }))),
  Install: lazy(() => routeLoaders.install().then((m) => ({ default: m.InstallPage }))),
};

/**
 * Minimal fallback used only when a route has to suspend outside a transition
 * (for example a cold deep link before the splash lifts). The real page
 * skeletons now live inside each page, under its own header.
 */
function RouteFallback() {
  return (
    <div
      className="min-h-[calc(100dvh-var(--rh-nav-h))]"
      aria-busy="true"
      aria-label="Loading page"
    />
  );
}

/**
 * Thin top bar that appears only if a navigation transition is still waiting
 * after a short delay, so fast/prefetched transitions never flash anything.
 */
function RouteProgress() {
  const pending = useNavigationPending();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!pending) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), 120);
    return () => window.clearTimeout(timer);
  }, [pending]);

  if (!pending || !visible) return null;
  return (
    <div className="rh-route-progress" aria-hidden="true">
      <span />
    </div>
  );
}

function RouteView() {
  const pathname = usePathname();
  const locationKey = useLocationKey();
  const match = matchRoute(pathname);
  usePageTitle(titleForRoute(match));

  let element: React.ReactNode;
  switch (match?.name) {
    case "home":
      element = <catalog.Home />;
      break;
    case "movies":
      element = <catalog.Movies />;
      break;
    case "tv-shows":
      element = <catalog.TvShows />;
      break;
    case "anime":
      element = <catalog.Anime />;
      break;
    case "detail":
      element = <catalog.Detail type={match.params.type} id={match.params.id} />;
      break;
    case "watch":
      element = <catalog.Watch type={match.params.type} id={match.params.id} />;
      break;
    case "search":
      element = <catalog.Search />;
      break;
    case "browse":
      element = <catalog.Browse />;
      break;
    case "my-list":
      element = <sections.MyList collection={match.params.collection} />;
      break;
    case "trailers":
      element = <catalog.Trailers />;
      break;
    case "calendar":
      element = <sections.Calendar />;
      break;
    case "cricket":
      element = <sections.Cricket />;
      break;
    case "f1":
      element = <sections.F1 />;
      break;
    case "games":
      element = <sections.Games />;
      break;
    case "revibe":
      element = <sections.Revibe />;
      break;
    case "notifications":
      element = <sections.Notifications />;
      break;
    case "whats-new":
      element = <sections.WhatsNew />;
      break;
    case "settings":
      element = <sections.Settings />;
      break;
    case "ott":
      element = match.params.id ? (
        <sections.OttCatalog id={match.params.id} />
      ) : (
        <sections.Ott />
      );
      break;
    case "watch-live":
      element = <sections.WatchLive kind={match.params.kind as "f1" | "cricket"} />;
      break;
    case "static":
      element = <misc.Static slug={match.params.slug} />;
      break;
    case "auth":
      element = <misc.Auth mode={match.params.mode} />;
      break;
    case "install":
      element = <misc.Install />;
      break;
    default:
      element = <misc.NotFound />;
  }

  return (
    <Suspense fallback={<RouteFallback />}>
      {/* Opacity-only fade, matching the Next template: it is safe for the
          watch page's fixed backdrop. Keyed by path+search so param changes
          remount the page and replay the fade. */}
      <div key={locationKey} className="animate-route-fade motion-reduce:animate-none">
        {element}
      </div>
    </Suspense>
  );
}

export default function App() {
  // RouterProvider must be outermost: AuthProvider calls useRouter() to return
  // to the page after a successful sign-in, and in the Next app the router
  // context was global. Nesting it inside would leave that hook context-less.
  return (
    <RouterProvider>
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    </RouterProvider>
  );
}

/**
 * The visible shell. Split from App so it can read the pathname: the watch and
 * revibe routes own their chrome (a floating back chip and a sticky header),
 * so they keep the site navbar out — and therefore the phone tab bar too.
 *
 * The bottom padding exists only where the phone-style tab bar is visible
 * (phones and coarse-pointer portrait tablets) and only on routes that show
 * chrome; it is what keeps page content clear of the fixed tab bar. Desktop
 * paddings are untouched.
 */
function AppShell() {
  const pathname = usePathname();
  const chrome =
    !pathname.startsWith("/watch") && !pathname.startsWith("/revibe");

  return (
    <>
      <BootSplash />
      <DisplaySettings />
      {/* The SPA uses page-level skeletons and a thin route progress bar; the
          full-screen wordmark overlay stays off. */}
      <PageLoader showOverlay={false} />
      <RouteProgress />
      <ResourceHints />
      <LibrarySync />
      <Navbar />
      <ToastHost />
      <main
        className={`min-h-[100dvh] flex-1 pt-[var(--rh-nav-h)] ${
          chrome ? "rh-tabbar-space" : ""
        }`}
      >
        <RouteView />
      </main>
      <Footer />
    </>
  );
}
