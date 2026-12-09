import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// The design system, verbatim. Every token, utility and animation the Next app
// shipped is defined here; the SPA does not override any of it.
//
// cricket.css and revibe.css are imported by their route wrappers instead:
// they are ~40 KB combined and only /cricket and /revibe need them, so they
// travel as their own CSS chunks rather than on every page.
import "../../src/app/globals.css";
import "./fonts.css";
import App from "./App";
import AppErrorBoundary from "./components/AppErrorBoundary";

// The recovery script in index.html reloads a failed boot with this param so the
// document is fetched fresh. Now that the app is running it has done its job, so
// drop it before anything reads the URL (routing, auth redirects, share links).
const bootUrl = new URL(window.location.href);
if (bootUrl.searchParams.has("rh-reload")) {
  bootUrl.searchParams.delete("rh-reload");
  window.history.replaceState(null, "", bootUrl.toString());
}

// App-shell caching for the installed app. Production builds only: a service
// worker in `vite dev` would cache hot-reload assets and make development
// stale and confusing.
if (__RH_PROD__ && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {
      // Offline support is an enhancement; a failed registration never blocks
      // the app.
    });
  });
}

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root");

createRoot(container).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>
);
