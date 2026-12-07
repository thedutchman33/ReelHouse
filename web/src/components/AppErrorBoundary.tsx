"use client";

import { Component, type ReactNode } from "react";

// ---------------------------------------------------------------------------
// Last-resort failure surface for the SPA.
//
// Without this, any render-time throw unmounts the whole tree and leaves an
// empty #root on a full-height dark body — indistinguishable from a black
// screen, with nothing telling the visitor what happened. That includes a crash
// from stale site data written by an older version of the app on the same
// origin (the store modules parse localStorage) and a failed route chunk.
//
// The fallback is deliberately plain: no design-system classes, no fonts, no
// images. It has to render when the app itself could not.
// ---------------------------------------------------------------------------

const PANEL: React.CSSProperties = {
  minHeight: "100dvh",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "24px",
  background: "#111212",
  color: "#f5f5f5",
  fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif",
  textAlign: "center",
};

const BUTTON: React.CSSProperties = {
  appearance: "none",
  border: "1px solid #3a3d3d",
  borderRadius: "8px",
  background: "#1c1e1e",
  color: "#f5f5f5",
  padding: "10px 18px",
  fontSize: "14px",
  fontFamily: "inherit",
  cursor: "pointer",
};

/**
 * Drop everything this origin has stored and reload.
 *
 * The stale-data case cannot be fixed by a reload alone: the offending value is
 * read again on the way back in, so the crash repeats. This is the one action
 * that clears it. It signs the visitor out, which is why it is a separate,
 * explicitly labelled button rather than what the reload does automatically.
 */
function resetSiteData(): void {
  try {
    window.localStorage.clear();
    window.sessionStorage.clear();
  } catch {
    // Storage disabled — nothing to clear.
  }
  window.location.reload();
}

interface State {
  failed: boolean;
}

export default class AppErrorBoundary extends Component<
  { children: ReactNode },
  State
> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    // Keep the cause visible in the console: the fallback tells a visitor what
    // to do, and this is what tells us what actually broke.
    console.error("[reelhouse] fatal render error", error);
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;

    return (
      <div style={PANEL}>
        <div style={{ maxWidth: "420px" }}>
          <p style={{ fontSize: "18px", fontWeight: 600, margin: "0 0 8px" }}>
            Reelhouse couldn&apos;t start
          </p>
          <p style={{ fontSize: "14px", lineHeight: 1.5, color: "#a3a8a8", margin: "0 0 20px" }}>
            Something in the app failed to load. Reloading usually fixes it. If it
            keeps happening, clear the stored data below.
          </p>
          <div style={{ display: "flex", gap: "10px", justifyContent: "center" }}>
            <button type="button" style={BUTTON} onClick={() => window.location.reload()}>
              Reload
            </button>
            <button type="button" style={BUTTON} onClick={resetSiteData}>
              Clear data &amp; reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}
