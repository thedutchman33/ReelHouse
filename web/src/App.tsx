import { Suspense, lazy } from "react";
import AuthProvider from "@/components/auth/AuthProvider";
import BootSplash from "@/components/common/BootSplash";
import PageLoader from "@/components/common/PageLoader";
import ResourceHints from "@/components/common/ResourceHints";
import LibrarySync from "@/components/auth/LibrarySync";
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
const catalog = {
  Home: lazy(() => import("./pages/catalog").then((m) => ({ default: m.HomePage }))),
  Movies: lazy(() => import("./pages/catalog").then((m) => ({ default: m.MoviesPage }))),
  TvShows: lazy(() => import("./pages/catalog").then((m) => ({ default: m.TvShowsPage }))),
  Anime: lazy(() => import("./pages/catalog").then((m) => ({ default: m.AnimePage }))),
  Browse: lazy(() => import("./pages/catalog").then((m) => ({ default: m.BrowsePage }))),
  Search: lazy(() => import("./pages/catalog").then((m) => ({ default: m.SearchPage }))),
  Detail: lazy(() => import("./pages/catalog").then((m) => ({ default: m.DetailPage }))),
  Watch: lazy(() => import("./pages/catalog").then((m) => ({ default: m.WatchPage }))),
  Trailers: lazy(() => import("./pages/catalog").then((m) => ({ default: m.TrailerFeedPage }))),
};

const sections = {
  // These two live in their own modules because each pulls a route-only
  // stylesheet; importing them from ./pages/sections would bundle both
  // stylesheets into every section route.
  Cricket: lazy(() => import("./pages/cricket").then((m) => ({ default: m.CricketPage }))),
  F1: lazy(() => import("./pages/sections").then((m) => ({ default: m.F1Page }))),
  Games: lazy(() => import("./pages/sections").then((m) => ({ default: m.GamesPage }))),
  Revibe: lazy(() => import("./pages/revibe").then((m) => ({ default: m.RevibeRoute }))),
  WhatsNew: lazy(() => import("./pages/sections").then((m) => ({ default: m.WhatsNewPage }))),
  Notifications: lazy(() => import("./pages/sections").then((m) => ({ default: m.NotificationsRoute }))),
  Settings: lazy(() => import("./pages/sections").then((m) => ({ default: m.SettingsPage }))),
  MyList: lazy(() => import("./pages/sections").then((m) => ({ default: m.MyListPage }))),
  Calendar: lazy(() => import("./pages/sections").then((m) => ({ default: m.CalendarPage }))),
  Ott: lazy(() => import("./pages/sections").then((m) => ({ default: m.OttIndexPage }))),
  OttCatalog: lazy(() => import("./pages/sections").then((m) => ({ default: m.OttCatalogPage }))),
  WatchLive: lazy(() => import("./pages/sections").then((m) => ({ default: m.WatchLivePage }))),
};

const misc = {
  Static: lazy(() => import("./pages/misc").then((m) => ({ default: m.StaticPage }))),
  Auth: lazy(() => import("./pages/misc").then((m) => ({ default: m.AuthPage }))),
  NotFound: lazy(() => import("./pages/misc").then((m) => ({ default: m.NotFoundPage }))),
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
  // Same wrapper tree as src/app/layout.tsx, in the same order: the splash and
  // loader sit above the page, the navbar is fixed, and <main> clears it with
  // --rh-nav-h. Nothing about the visual shell changes.
  return (
    // RouterProvider must be outermost: AuthProvider calls useRouter() to return
    // to the page after a successful sign-in, and in the Next app the router
    // context was global. Nesting it inside would leave that hook context-less.
    <RouterProvider>
      <AuthProvider>
        <BootSplash />
        {/* The SPA shows route-shaped skeletons; the old full-screen wordmark
            overlay would cover them (and the shell is not remounted any more). */}
        <PageLoader showOverlay={false} />
        <ResourceHints />
        <LibrarySync />
        <Navbar />
        <ToastHost />
        <main className="min-h-[100dvh] flex-1 pt-[var(--rh-nav-h)]">
          <RouteView />
        </main>
        <Footer />
      </AuthProvider>
    </RouterProvider>
  );
}
