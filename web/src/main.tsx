import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// The design system, verbatim. Every token, utility and animation the Next app
// shipped is defined here; the SPA does not override any of it.
import "../../src/app/globals.css";
import "../../src/app/cricket/cricket.css";
import "../../src/app/revibe/revibe.css";
import "./fonts.css";
import App from "./App";

const container = document.getElementById("root");
if (!container) throw new Error("Missing #root");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>
);
