// ---------------------------------------------------------------------------
// Install page (/install).
//
// Reachable from the phone Settings page and from the More sheet's settings
// entry point. It is not linked from desktop navigation, so the desktop site
// is unchanged.
// ---------------------------------------------------------------------------
import { useState } from "react";
import { Link } from "../router";
import { promptInstall, useCanInstall, useIsInstalled } from "@/lib/pwa";

const ANDROID_STEPS = [
  "Open this page in Chrome.",
  "Tap Install app (or the ⋮ menu → Add to Home screen).",
  "Reelhouse opens full-screen, without the browser bar.",
];

const IOS_STEPS = [
  "Open this page in Safari.",
  "Tap Share, then Add to Home Screen.",
  "Reelhouse opens full-screen from your Home Screen.",
];

export function InstallPage() {
  const canInstall = useCanInstall();
  const installed = useIsInstalled();
  const [result, setResult] = useState<string | null>(null);

  return (
    <div className="red-accent relative isolate min-h-[100dvh] overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(800px_460px_at_50%_-10%,rgba(225,29,42,0.12),transparent_65%)]"
      />
      <div className="container-rh pb-16 pt-[calc(var(--rh-nav-h)+1.5rem)]">
        <p className="eyebrow">Reelhouse</p>
        <h1 className="mt-2 font-display text-4xl uppercase leading-none tracking-wide text-white sm:text-5xl">
          Install app
        </h1>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted">
          Add Reelhouse to your Home Screen and it opens full-screen like an app — no store, no
          download.
        </p>

        {installed ? (
          <p className="mt-6 rounded-xl border border-accent/25 bg-accent/10 px-4 py-3 text-sm text-accent">
            Reelhouse is already installed on this device.
          </p>
        ) : (
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              disabled={!canInstall}
              onClick={async () => {
                const outcome = await promptInstall();
                setResult(
                  outcome === "accepted"
                    ? "Installing — check your Home Screen."
                    : outcome === "dismissed"
                      ? "Install dismissed. You can try again from your browser menu."
                      : "Use your browser's menu to add Reelhouse to your Home Screen."
                );
              }}
              className="btn-accent h-12 px-6 disabled:cursor-default disabled:opacity-50"
            >
              Install app
            </button>
            <Link href="/" className="btn-ghost h-12 px-6">
              Continue in browser
            </Link>
          </div>
        )}

        {result && <p className="mt-4 text-sm text-muted">{result}</p>}

        <div className="mt-10 grid gap-4 md:grid-cols-2">
          <section className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5">
            <h2 className="font-display text-2xl uppercase tracking-wide text-text">iPhone & iPad</h2>
            <ol className="mt-3 space-y-2 text-sm text-muted">
              {IOS_STEPS.map((step, index) => (
                <li key={step} className="flex gap-2">
                  <span className="text-accent">{index + 1}.</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </section>
          <section className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5">
            <h2 className="font-display text-2xl uppercase tracking-wide text-text">Android</h2>
            <ol className="mt-3 space-y-2 text-sm text-muted">
              {ANDROID_STEPS.map((step, index) => (
                <li key={step} className="flex gap-2">
                  <span className="text-accent">{index + 1}.</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <p className="mt-8 max-w-xl text-xs leading-relaxed text-muted/80">
          The installed app keeps a copy of the shell so it can start without a connection. Titles,
          artwork and playback still come from the network.
        </p>
      </div>
    </div>
  );
}
