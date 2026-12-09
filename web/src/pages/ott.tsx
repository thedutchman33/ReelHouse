// ---------------------------------------------------------------------------
// OTT directory (/ott, /ott/:id).
// ---------------------------------------------------------------------------
import { useEffect } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import MediaGrid from "@/components/media/MediaGrid";
import OttLogo from "@/components/ott/OttLogo";
import OttCatalogSearch from "@/components/browse/OttCatalogSearch";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/player/icons";
import type { MediaSummary } from "@/types";
import { Link } from "../router";
import { useApi } from "../lib/api";

interface FeaturedProvider {
  id: number;
  name: string;
  logoUrl: string;
}

export function OttIndexPage() {
  const { data, loading } = useApi<{ providers: FeaturedProvider[] }>("/api/ott");
  const providers = data?.providers ?? [];

  return (
    <div className="container-rh py-8">
      <p className="eyebrow">Browse by service</p>
      <h1 className="mt-1 font-display text-4xl uppercase leading-none tracking-wide sm:text-5xl">
        OTT
      </h1>
      <p className="mt-2 max-w-xl text-sm text-muted">
        Availability reflects TMDB OTT data for the US region. Cards open the
        titles that TMDB lists for each service.
      </p>

      {providers.length === 0 ? (
        <div className="mt-8 rounded-xl border border-dashed border-white/15 bg-surface/40 px-6 py-16 text-center">
          <p className="text-lg font-semibold text-text">
            {loading ? "Loading OTT platforms…" : "OTT data unavailable"}
          </p>
          {!loading && (
            <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
              The metadata source did not return OTT data for this region. Add a
              TMDB API key to enable it.
            </p>
          )}
        </div>
      ) : (
        <div className="mt-8 flex flex-wrap gap-3">
          {providers.map((p) => (
            <Link
              key={p.id}
              href={`/ott/${p.id}`}
              aria-label={`Browse titles on ${p.name}`}
              className="group flex h-[80px] w-[164px] items-center justify-center overflow-hidden rounded-[14px] border border-white/[0.06] bg-surface transition-transform duration-200 hover:-translate-y-0.5"
            >
              <OttLogo
                name={p.name}
                fallbackSrc={p.logoUrl}
                className="h-full w-full px-4 py-3 sm:px-5 sm:py-4"
              />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

interface OttCatalogPayload {
  redirectTo?: string;
  provider: { id: number; name: string; logoUrl: string };
  items: MediaSummary[];
  page: number;
  q: string;
  region: string;
  hasNext: boolean;
}

export function OttCatalogPage({ id }: { id: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const page = Math.max(1, Number(params.get("page")) || 1);
  const q = (params.get("q") ?? "").trim();
  const { data, error } = useApi<OttCatalogPayload>(
    `/api/ott/${encodeURIComponent(id)}?page=${page}&q=${encodeURIComponent(q)}`
  );

  // A reseller catalog resolves to the brand's flagship page, exactly as the
  // server-side redirect did.
  useEffect(() => {
    if (data?.redirectTo) router.replace(data.redirectTo);
  }, [data?.redirectTo, router]);

  if (data?.redirectTo) return null;

  if (error || (data && !data.provider)) {
    return (
      <div className="container-rh py-8">
        <div className="rounded-xl border border-dashed border-white/15 bg-surface/40 px-6 py-16 text-center">
          <p className="text-lg font-semibold text-text">OTT platform not found</p>
          <Link href="/ott" className="btn-ghost mt-6">
            All OTT platforms
          </Link>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="container-rh py-8">
        <div className="h-16 w-24 animate-pulse rounded-xl bg-white/5" />
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, index) => (
            <div key={index} className="aspect-[2/3] animate-pulse rounded-lg bg-white/5" />
          ))}
        </div>
      </div>
    );
  }

  const { provider, items } = data;
  const pageHref = (p: number) =>
    q ? `/ott/${provider.id}?page=${p}&q=${encodeURIComponent(q)}` : `/ott/${provider.id}?page=${p}`;

  return (
    <div className="container-rh py-8">
      <nav aria-label="Breadcrumb" className="mb-4 text-xs text-muted">
        <Link href="/ott" className="transition hover:text-text">
          OTT
        </Link>
        <span className="mx-1.5">/</span>
        <span className="text-text/80">{provider.name}</span>
      </nav>
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-xl border border-white/[0.06] bg-surface p-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={provider.logoUrl}
            alt={provider.name}
            className="max-h-full max-w-full object-contain"
            draggable={false}
          />
        </div>
        <div>
          <p className="eyebrow">Where to watch · {data.region}</p>
          <h1 className="mt-1 font-display text-3xl uppercase tracking-wide sm:text-4xl">
            {provider.name}
          </h1>
        </div>
      </div>

      <OttCatalogSearch providerId={provider.id} initialQuery={q} />

      <div className="mt-6">
        {q && items.length > 0 && (
          <p className="mb-4 text-sm text-muted">
            {items.length} result{items.length === 1 ? "" : "s"} matching “{q}” in {provider.name}
          </p>
        )}
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed border-white/15 bg-surface/40 px-6 py-14 text-center text-sm text-muted">
            {q
              ? `Nothing in ${provider.name}'s catalog matches “${q}”.`
              : "No titles returned for this OTT platform right now."}
          </p>
        ) : (
          <MediaGrid items={items} />
        )}
      </div>

      {(data.page > 1 || data.hasNext) && (
        <nav className="mt-8 flex items-center justify-center gap-3" aria-label="Pagination">
          {data.page > 1 ? (
            <Link href={pageHref(data.page - 1)} className="btn-ghost h-9 px-4">
              <ChevronLeftIcon size={16} />
              Previous
            </Link>
          ) : (
            <span className="btn-ghost h-9 cursor-not-allowed px-4 opacity-40" aria-disabled="true">
              <ChevronLeftIcon size={16} />
              Previous
            </span>
          )}
          <span className="text-sm text-muted">{data.page}</span>
          {data.hasNext ? (
            <Link href={pageHref(data.page + 1)} className="btn-ghost h-9 px-4">
              Next
              <ChevronRightIcon size={16} />
            </Link>
          ) : (
            <span className="btn-ghost h-9 cursor-not-allowed px-4 opacity-40" aria-disabled="true">
              Next
              <ChevronRightIcon size={16} />
            </span>
          )}
        </nav>
      )}
    </div>
  );
}
