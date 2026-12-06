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

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
);
