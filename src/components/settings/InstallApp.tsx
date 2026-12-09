"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { promptInstall, useCanInstall, useIsInstalled } from "@/lib/pwa";

/**
 * Phone-only settings entry for the installed app. Renders nothing at 768px
 * and up, so the tablet and desktop settings page is unchanged.
 */
export default function InstallApp() {
  const [phone, setPhone] = useState(false);
  const canInstall = useCanInstall();
  const installed = useIsInstalled();
  const [result, setResult] = useState<string | null>(null);

  useEffect(() => {
    const query = window.matchMedia("(max-width: 767px)");
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  if (!phone) return null;

  return (
    <section id="install" className="scroll-mt-28">
      <header className="mb-3.5">
        <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
          App
        </h2>
      </header>
      <div className="nm-raise-sm flex items-center gap-3 rounded-xl px-3.5 py-3 sm:px-4">
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-medium text-foreground sm:text-sm">
            Install Reelhouse
          </div>
          <div className="mt-1 text-[11px] leading-relaxed text-muted sm:text-xs">
            {installed
              ? "Installed on this device."
              : "Add it to your Home Screen for a full-screen app with no browser bar."}
          </div>
          {result && <div className="mt-1 text-[11px] text-accent">{result}</div>}
        </div>
        {!installed && (
          <button
            type="button"
            disabled={!canInstall}
            onClick={async () => {
              const outcome = await promptInstall();
              setResult(
                outcome === "accepted"
                  ? "Installing…"
                  : outcome === "dismissed"
                    ? "Dismissed."
                    : "Use your browser menu to install."
              );
            }}
            className="shrink-0 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-accent-ink transition hover:bg-accent-strong disabled:opacity-50"
          >
            Install
          </button>
        )}
      </div>
      <Link
        href="/install"
        className="mt-2 inline-block px-1 text-[11px] text-muted underline-offset-2 hover:text-foreground hover:underline"
      >
        Installation help
      </Link>
    </section>
  );
}
