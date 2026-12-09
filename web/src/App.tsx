import { Suspense, lazy } from "react";
import AuthProvider from "@/components/auth/AuthProvider";
import BootSplash from "@/components/common/BootSplash";
import PageLoader from "@/components/common/PageLoader";
import ResourceHints from "@/components/common/ResourceHints";
import LibrarySync from "@/components/auth/LibrarySync";
import DisplaySettings from "@/components/system/DisplaySettings";
import Navbar from "@/components/navigation/Navbar";
import ToastHost from "@/components/common/ToastHost";
import Footer from "@/components/common/Footer";
import RouteSkeleton from "./components/RouteSkeleton";
import { RouterProvider, useNavigationKey, usePathname } from "./router";
import { matchRoute } from "./routes";
import { titleForRoute, usePageTitle } from "./lib/page-title";

// Route-level code splitting. The four catalog groups are separate chunks so a
// visit to /games never downloads the player, and the home page never downloads
// the cricket dashboard.
// Each route gets its own module. Previously all nine catalog routes resolved
// to ./pages/catalog and every section route to ./pages/sections, so Rollup
// emitted two chunks: home shipped the player, detail page, search and browse
// filters; any section shipped the F1 dashboard, games, calendar, settings and
// My List. Splitting the modules is what makes the lazy() boundaries real.
const catalog = {
  Home: lazy(() => import("./pages/home").then((m) => ({ default: m.HomePage }))),
  Movies: lazy(() => import("./pages/browse").then((m) => ({ default: m.MoviesPage }))),
  TvShows: lazy(() => import("./pages/browse").then((m) => ({ default: m.TvShowsPage }))),
  Anime: lazy(() => import("./pages/browse").then((m) => ({ default: m.AnimePage }))),
  Browse: lazy(() => import("./pages/browse").then((m) => ({ default: m.BrowsePage }))),
  Search: lazy(() => import("./pages/search").then((m) => ({ default: m.SearchPage }))),
  Detail: lazy(() => import("./pages/detail").then((m) => ({ default: m.DetailPage }))),
  Watch: lazy(() => import("./pages/watch").then((m) => ({ default: m.WatchPage }))),
  Trailers: lazy(() => import("./pages/trailers").then((m) => ({ default: m.TrailerFeedPage }))),
  Doomsday: lazy(() => import("./pages/doomsday").then((m) => ({ default: m.DoomsdayPage }))),
};

const sections = {
  // Cricket and ReVibe carry route-only stylesheets, so they own their modules.
  Cricket: lazy(() => import("./pages/cricket").then((m) => ({ default: m.CricketPage }))),
  F1: lazy(() => import("./pages/f1").then((m) => ({ default: m.F1Page }))),
  Games: lazy(() => import("./pages/games").then((m) => ({ default: m.GamesPage }))),
  Revibe: lazy(() => import("./pages/revibe").then((m) => ({ default: m.RevibeRoute }))),
  WhatsNew: lazy(() => import("./pages/whats-new").then((m) => ({ default: m.WhatsNewPage }))),
  Notifications: lazy(() => import("./pages/notifications").then((m) => ({ default: m.NotificationsRoute }))),
  Settings: lazy(() => import("./pages/settings").then((m) => ({ default: m.SettingsPage }))),
  MyList: lazy(() => import("./pages/my-list").then((m) => ({ default: m.MyListPage }))),
  Calendar: lazy(() => import("./pages/calendar").then((m) => ({ default: m.CalendarPage }))),
  Ott: lazy(() => import("./pages/ott").then((m) => ({ default: m.OttIndexPage }))),
  OttCatalog: lazy(() => import("./pages/ott").then((m) => ({ default: m.OttCatalogPage }))),
  WatchLive: lazy(() => import("./pages/watch-live").then((m) => ({ default: m.WatchLivePage }))),
};

const misc = {
  Static: lazy(() => import("./pages/misc").then((m) => ({ default: m.StaticPage }))),
  Auth: lazy(() => import("./pages/misc").then((m) => ({ default: m.AuthPage }))),
  NotFound: lazy(() => import("./pages/misc").then((m) => ({ default: m.NotFoundPage }))),
  Install: lazy(() => import("./pages/install").then((m) => ({ default: m.InstallPage }))),
};

function RouteView() {
  const pathname = usePathname();
  const navigationKey = useNavigationKey();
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
    case "doomsday":
      element = <catalog.Doomsday />;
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
    <Suspense fallback={<RouteSkeleton match={match} />}>
      <div key={navigationKey} className="contents">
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
      {/* The SPA shows route-shaped skeletons; the old full-screen wordmark
          overlay would cover them (and the shell is not remounted any more). */}
      <PageLoader showOverlay={false} />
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
