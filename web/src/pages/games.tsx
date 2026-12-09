// ---------------------------------------------------------------------------
// Games route (/games).
// ---------------------------------------------------------------------------
import GamesHub from "@/components/games/GamesHub";
import { useApi } from "../lib/api";

export function GamesPage() {
  const { data, loading } = useApi<Parameters<typeof GamesHub>[0]["feed"]>("/api/games");

  return (
    <div className="games-accent relative isolate min-h-[100dvh] overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(1100px_620px_at_74%_-10%,rgba(250,204,21,0.10),transparent_65%)]" />
        <div className="absolute inset-0 opacity-[0.05] [background-image:linear-gradient(to_right,#fff_1px,transparent_1px),linear-gradient(to_bottom,#fff_1px,transparent_1px)] [background-size:64px_64px] [mask-image:radial-gradient(72%_58%_at_50%_16%,#000_8%,transparent_100%)]" />
      </div>

      <div className="container-rh pb-14 pt-14">
        <header className="relative mb-8">
          <p className="eyebrow flex items-center gap-2">
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_6px_rgb(250_204_21/0.8)]"
            />
            Browser · Auto-synced
          </p>

          <div className="mt-2 flex flex-wrap items-end gap-x-4 gap-y-2">
            <h1 className="font-display text-4xl font-black uppercase leading-none tracking-wide text-white sm:text-5xl">
              Games
            </h1>
            <p className="pb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-accent/80">
              Play in your browser
            </p>
          </div>

          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
            Decompiled, recompiled and reverse-engineered games, plus the wider
            world of web ports — all launchable from a tab.
          </p>
        </header>

        {data ? (
          <GamesHub feed={data} />
        ) : (
          loading && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {Array.from({ length: 10 }).map((_, index) => (
                <div key={index} className="aspect-[4/3] animate-pulse rounded-xl bg-white/5" />
              ))}
            </div>
          )
        )}
      </div>
    </div>
  );
}
