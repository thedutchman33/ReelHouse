// ---------------------------------------------------------------------------
// Trailer feed route (/trailers).
// ---------------------------------------------------------------------------
import { useSearchParams } from "next/navigation";
import TrailersView from "@/components/trailers/TrailersView";
import { useApi } from "../lib/api";

export function TrailerFeedPage() {
  const params = useSearchParams();
  const kind = params.get("type") ?? "all";
  const page = params.get("page") ?? "1";
  const { data, loading } = useApi<Parameters<typeof TrailersView>[0]["feed"]>(
    `/api/trailers?type=${encodeURIComponent(kind)}&page=${encodeURIComponent(page)}`
  );

  return (
    <div className="red-accent relative isolate min-h-[100dvh] overflow-hidden">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(900px_520px_at_75%_-14%,rgba(225,29,42,0.1),transparent_68%)]" />
      </div>

      <div className="container-rh pb-16 pt-[calc(var(--rh-nav-h)+1.5rem)]">
        <header className="mx-auto w-full max-w-[610px]">
          <h1 className="font-display text-4xl font-black uppercase leading-none tracking-wide text-white sm:text-5xl">
            Trailers
          </h1>
        </header>

        <div className="mt-6">
          {data ? (
            <TrailersView feed={data} kind={kind as "all" | "movie" | "tv"} />
          ) : (
            loading && (
              <div className="mx-auto grid w-full max-w-[610px] gap-6">
                {Array.from({ length: 3 }).map((_, index) => (
                  <div key={index} className="aspect-video animate-pulse rounded-xl bg-white/5" />
                ))}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
