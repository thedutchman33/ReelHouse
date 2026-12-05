import type { RouteMatch } from "../routes";

// ---------------------------------------------------------------------------
// Route-shaped skeletons for client-side navigation.
//
// These are intentionally shaped like the destination, not like a generic
// spinner: browse pages keep their header/filter/grid geometry and detail pages
// keep their backdrop/poster/hero geometry. The skeleton owns at least one
// viewport of height, so the footer can never jump into view while data loads.
// ---------------------------------------------------------------------------

const PULSE = "animate-pulse bg-white/[0.07]";
const POSTER_GRID =
  "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6";

function Line({ className = "" }: { className?: string }) {
  return <div className={`rounded-md ${PULSE} ${className}`} />;
}

function PosterGrid({ count = 12 }: { count?: number }) {
  return (
    <div className={POSTER_GRID} aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className={`aspect-[2/3] rounded-xl ${PULSE}`} />
      ))}
    </div>
  );
}

function PageShell({
  label,
  children,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`min-h-[calc(100dvh-var(--rh-nav-h))] ${className}`}
      aria-busy="true"
      aria-label={label}
    >
      {children}
    </div>
  );
}

function BrowseSkeleton({ type = "all" }: { type?: string }) {
  const title =
    type === "movie"
      ? "Movies"
      : type === "tv"
        ? "TV Shows"
        : type === "anime"
          ? "Anime"
          : "Browse";

  return (
    <PageShell label={`Loading ${title}`} className="relative isolate overflow-hidden">
      <div className="container-rh pb-14 pt-12">
        <Line className="h-3 w-20" />
        <Line className="mt-3 h-14 w-56 sm:w-72" />
        <Line className="mt-3 h-4 w-full max-w-xl" />

        <div className="mt-8 grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
          <aside className="hidden space-y-4 lg:block" aria-hidden="true">
            <Line className="h-10 w-full rounded-xl" />
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className={`rounded-xl p-4 ${PULSE}`}>
                <Line className="h-3 w-20 bg-white/10" />
                <div className="mt-4 flex flex-wrap gap-2">
                  {Array.from({ length: 4 }).map((_, chip) => (
                    <Line key={chip} className="h-7 w-16 bg-white/10" />
                  ))}
                </div>
              </div>
            ))}
          </aside>

          <div className="min-w-0">
            <Line className="h-11 w-full rounded-xl" />
            <div className="mt-5 flex items-center justify-between gap-4">
              <Line className="h-4 w-32" />
              <Line className="h-9 w-28 rounded-lg" />
            </div>
            <div className="mt-5">
              <PosterGrid />
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

function HomeSkeleton() {
  return (
    <PageShell label="Loading home" className="relative isolate overflow-hidden">
      <div className="-mt-[var(--rh-nav-h)]">
        <div className={`h-[72svh] min-h-[520px] w-full ${PULSE}`} />
      </div>
      <div className="container-rh relative z-10 -mt-24 pb-16">
        <Line className="h-3 w-24" />
        <Line className="mt-3 h-9 w-52" />
        <div className="mt-6">
          <PosterGrid count={12} />
        </div>
      </div>
    </PageShell>
  );
}

export function DetailSkeleton() {
  return (
    <PageShell label="Loading title">
      <section className="relative -mt-[var(--rh-nav-h)]">
        <div
          className={`h-[68svh] min-h-[calc(460px+var(--rh-nav-h))] w-full ${PULSE}`}
        >
          <div className="h-full w-full bg-gradient-to-t from-bg via-bg/45 to-transparent" />
        </div>

        <div className="container-rh relative -mt-[30svh] pb-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
            <div className={`poster-frame w-32 shrink-0 sm:w-48 lg:w-56 ${PULSE}`} />
            <div className="min-w-0 flex-1 pb-2">
              <Line className="h-3 w-16" />
              <Line className="mt-4 h-12 w-3/4 max-w-xl" />
              <div className="mt-4 flex gap-3">
                <Line className="h-4 w-12" />
                <Line className="h-4 w-10" />
                <Line className="h-4 w-16" />
              </div>
              <div className="mt-4 flex gap-2">
                <Line className="h-7 w-20 rounded-full" />
                <Line className="h-7 w-24 rounded-full" />
              </div>
              <Line className="mt-5 h-4 w-full max-w-2xl" />
              <Line className="mt-2 h-4 w-5/6 max-w-xl" />
              <div className="mt-6 flex gap-3">
                <Line className="h-11 w-28 rounded-full" />
                <Line className="h-11 w-28 rounded-full" />
                <Line className="h-11 w-11 rounded-full" />
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="container-rh space-y-8 pb-16">
        <div>
          <Line className="h-3 w-24" />
          <div className="mt-4 flex gap-3 overflow-hidden">
            {Array.from({ length: 8 }).map((_, index) => (
              <div key={index} className={`h-24 w-40 shrink-0 rounded-xl ${PULSE}`} />
            ))}
          </div>
        </div>
        <div>
          <Line className="h-7 w-40" />
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <Line key={index} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    </PageShell>
  );
}

export function WatchSkeleton() {
  return (
    <PageShell label="Loading player" className="bg-black">
      <div className="mx-auto w-full max-w-[1500px] px-3 py-4 sm:px-5">
        <div className={`aspect-video w-full max-h-[72svh] rounded-xl ${PULSE}`} />
        <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <Line className="h-3 w-20" />
            <Line className="mt-3 h-8 w-2/3 max-w-md" />
            <Line className="mt-3 h-4 w-40" />
          </div>
          <Line className="h-10 w-28 rounded-full" />
        </div>
        <div className="mt-6 flex gap-2 overflow-hidden">
          {Array.from({ length: 10 }).map((_, index) => (
            <Line key={index} className="h-14 w-24 shrink-0 rounded-lg" />
          ))}
        </div>
      </div>
    </PageShell>
  );
}

function F1Skeleton() {
  return (
    <PageShell label="Loading Formula 1">
      <div className="container-rh pb-14 pt-14">
        <Line className="h-3 w-28 bg-[#e10600]/30" />
        <div className="mt-3 flex items-center gap-4">
          <Line className="h-10 w-20 rounded-md bg-[#e10600]/25" />
          <Line className="h-12 w-52" />
        </div>
        <Line className="mt-3 h-4 w-full max-w-xl" />

        <div className="mt-8 space-y-6">
          <div className="f1-card rounded-2xl p-6 md:p-8">
            <div className="flex items-center justify-between gap-4">
              <Line className="h-3 w-32 bg-[#e10600]/25" />
              <Line className="h-7 w-24 rounded-lg" />
            </div>
            <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_auto] lg:items-center">
              <div>
                <Line className="h-4 w-28 bg-[#e10600]/20" />
                <Line className="mt-4 h-12 w-3/4 max-w-xl" />
                <Line className="mt-4 h-4 w-64" />
                <Line className="mt-2 h-4 w-48" />
                <div className="mt-6 flex gap-3">
                  <Line className="h-11 w-32 rounded-lg" />
                  <Line className="h-11 w-24 rounded-lg" />
                </div>
              </div>
              <Line className="h-40 w-full min-w-64 rounded-2xl lg:w-80" />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="f1-card rounded-2xl p-5">
                <Line className="h-3 w-24" />
                <Line className="mt-4 h-7 w-20" />
                <Line className="mt-3 h-4 w-full" />
                <Line className="mt-2 h-4 w-2/3" />
              </div>
            ))}
          </div>

          <div className="f1-card rounded-2xl p-6">
            <Line className="h-5 w-36" />
            <div className="mt-5 space-y-3">
              {Array.from({ length: 6 }).map((_, index) => (
                <Line key={index} className="h-11 w-full rounded-lg" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </PageShell>
  );
}

function CricketSkeleton() {
  return (
    <PageShell label="Loading Cricket">
      <div className="container-rh pb-14 pt-14">
        <Line className="h-3 w-28 bg-[#3f78d8]/30" />
        <div className="mt-3 flex items-center gap-4">
          <Line className="h-10 w-10 rounded-full bg-[#3f78d8]/25" />
          <div className="flex-1">
            <Line className="h-4 w-24" />
            <Line className="mt-2 h-10 w-40" />
          </div>
        </div>

        <div className="mt-8 space-y-6">
          <div className="f1-card rounded-2xl p-6 md:p-8">
            <div className="flex items-center justify-between gap-4">
              <Line className="h-3 w-40 bg-[#3f78d8]/25" />
              <Line className="h-8 w-44 rounded-lg" />
            </div>
            <div className="mt-8 grid gap-6 md:grid-cols-[1fr_auto_1fr]">
              <div>
                <Line className="h-4 w-24" />
                <Line className="mt-3 h-8 w-36" />
              </div>
              <Line className="h-16 w-24 rounded-xl" />
              <div className="md:text-right">
                <Line className="ml-auto h-4 w-24" />
                <Line className="ml-auto mt-3 h-8 w-36" />
              </div>
            </div>
            <Line className="mt-8 h-14 w-full rounded-xl" />
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="f1-card rounded-2xl p-5">
                <Line className="h-3 w-28" />
                <Line className="mt-4 h-8 w-24" />
                <Line className="mt-3 h-4 w-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </PageShell>
  );
}

function SettingsSkeleton() {
  return (
    <PageShell label="Loading settings">
      <div className="container-rh pb-16 pt-14">
        <Line className="h-3 w-20" />
        <Line className="mt-3 h-12 w-56" />

        <div className="mt-8 grid gap-8 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="h-fit rounded-2xl border border-white/[0.07] bg-white/[0.02] p-3 lg:sticky lg:top-24">
            {Array.from({ length: 5 }).map((_, index) => (
              <Line key={index} className="mb-2 h-10 w-full rounded-lg last:mb-0" />
            ))}
          </aside>

          <div className="space-y-6">
            {Array.from({ length: 3 }).map((_, section) => (
              <div
                key={section}
                className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5 sm:p-7"
              >
                <Line className="h-3 w-24" />
                <Line className="mt-3 h-7 w-44" />
                <div className="mt-6 space-y-4">
                  <Line className="h-12 w-full rounded-xl" />
                  <Line className="h-12 w-full rounded-xl" />
                  <div className="flex gap-3">
                    <Line className="h-10 w-28 rounded-lg" />
                    <Line className="h-10 w-28 rounded-lg" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </PageShell>
  );
}

function TextPageSkeleton() {
  return (
    <PageShell label="Loading page">
      <div className="container-rh pb-16 pt-14">
        <Line className="h-3 w-20" />
        <Line className="mt-3 h-12 w-64" />
        <Line className="mt-4 h-4 w-full max-w-2xl" />
        <div className="mt-10 space-y-3">
          {Array.from({ length: 8 }).map((_, index) => (
            <Line key={index} className="h-4 w-full max-w-3xl" />
          ))}
        </div>
      </div>
    </PageShell>
  );
}

export default function RouteSkeleton({ match }: { match: RouteMatch | null }) {
  switch (match?.name) {
    case "home":
      return <HomeSkeleton />;
    case "movies":
      return <BrowseSkeleton type="movie" />;
    case "tv-shows":
      return <BrowseSkeleton type="tv" />;
    case "anime":
      return <BrowseSkeleton type="anime" />;
    case "browse":
      return <BrowseSkeleton type="all" />;
    case "detail":
      return <DetailSkeleton />;
    case "watch":
      return <WatchSkeleton />;
    case "f1":
      return <F1Skeleton />;
    case "cricket":
      return <CricketSkeleton />;
    case "settings":
      return <SettingsSkeleton />;
    default:
      return <TextPageSkeleton />;
  }
}
