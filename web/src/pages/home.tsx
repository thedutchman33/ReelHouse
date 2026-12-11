// ---------------------------------------------------------------------------
// Home route.
//
// Split out of ./catalog so /watch, /movie/:id, /movies and /search no longer
// ship the home composition (and, more importantly, so home no longer ships
// the player, detail page, browse filters or search page that used to live in
// the same module).
//
// Every viewport requests the same full row set at mount. A lazy "load more"
// sentinel used to gate the shelves on phones and portrait tablets, and when it
// failed to attach the page ended after the first three rows.
// ---------------------------------------------------------------------------
import { useEffect, useMemo, useRef, useState } from "react";
import Hero from "@/components/hero/Hero";
import MediaRow from "@/components/media/MediaRow";
import ContinueWatching from "@/components/media/ContinueWatching";
import MyShowsRail from "@/components/media/MyShowsRail";
import MyFeedRow from "@/components/media/MyFeedRow";
import OttRow from "@/components/ott/OttRow";
import MoreOnReelhouse from "@/components/home/MoreOnReelhouse";
import { DoomsdayPromo } from "../components/home/DoomsdayPromo";
import SafetyNotice from "@/components/common/SafetyNotice";
import type { MediaRow as RowType, MediaSummary } from "@/types";
import { HOME_ROW_KEYS, homeRowPath } from "@/lib/home-rows";
import { apiGet, useApi } from "../lib/api";

const ROW_EYEBROWS: Record<string, string> = {
  trending: "Most Watched",
  top10: "Ranked Today",
  topIndia: "India Rankings",
  bollywood: "From India",
  doomsday: "Marvel Watch Order",
  anime: "Japanese Animation",
  new: "Just Arrived",
  acclaimed: "Highest Rated",
  scifi: "Genre Spotlight",
  action: "Genre Spotlight",
  thriller: "Genre Spotlight",
  feelgood: "Genre Spotlight",
};

interface HomePayload {
  providers: Parameters<typeof OttRow>[0]["providers"];
  live: boolean;
  hero: { items: MediaSummary[] };
}

interface HeroArt {
  certification: string | null;
  logoUrl: string | null;
}

/** /api/home/rows/all: rows already at the edge, plus the ones to fetch. */
interface HomeRowsBatch {
  rows: Record<string, RowType>;
  missing: string[];
}

/** Below this width a rail is trimmed to keep the phone DOM small. */
const PHONE_QUERY = "(max-width: 767px)";
/** Rail cards mounted per row on a phone; the rest of the catalogue is still
 *  reachable through its section route. */
const PHONE_ROW_ITEMS = 12;

function isPhoneNow(): boolean {
  // The SPA renders on the client only, so this is the real first value rather
  // than a post-hydration correction that would start every request anyway.
  return typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches;
}

export function HomePage() {
  const [attempt, setAttempt] = useState(0);
  const { data, loading, error } = useApi<HomePayload>("/api/home", attempt);
  const [art, setArt] = useState<Record<string, HeroArt>>({});
  const [rows, setRows] = useState<RowType[]>([]);
  const [phone, setPhone] = useState(isPhoneNow);
  const loadedKeys = useRef(new Set<string>());

  // Hero slides arrive with the frame; logos/certifications are merged in as
  // their single batched request lands, so the hero paints without waiting.
  const hero = useMemo(() => {
    const items = data?.hero?.items ?? [];
    return items.map((item) => {
      const hit = art[`${item.type}:${item.tmdbId}`];
      if (!hit) return item;
      return {
        ...item,
        certification: hit.certification ?? undefined,
        logoUrl: hit.logoUrl ?? undefined,
      };
    });
  }, [data, art]);

  // One request for every slide's artwork instead of one per slide.
  useEffect(() => {
    const keys = (data?.hero?.items ?? [])
      .filter((item) => item.tmdbId)
      .map((item) => `${item.type}:${item.tmdbId}`);
    if (!keys.length) return;

    const controller = new AbortController();
    let alive = true;
    apiGet<{ art: Record<string, HeroArt> }>(
      `/api/home/hero-art?items=${encodeURIComponent(keys.join(","))}`,
      controller.signal
    )
      .then((payload) => {
        if (!alive) return;
        setArt((current) => ({ ...current, ...payload.art }));
      })
      .catch(() => {
        // Logos and certifications are decoration: the text title stays.
      });

    return () => {
      alive = false;
      controller.abort();
    };
  }, [data]);

  useEffect(() => {
    const mq = window.matchMedia(PHONE_QUERY);
    const update = () => setPhone(mq.matches);
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Retry drops the rows already on screen and asks for them again.
  useEffect(() => {
    setRows([]);
    loadedKeys.current.clear();
  }, [attempt]);

  // Rows start at mount instead of waiting for /api/home, so the hero request
  // is no longer a serial hop in front of them. They are read through the
  // cache-only aggregate: composing all twelve on a miss would exceed the Free
  // plan's CPU budget, and one request per row costs twelve round trips.
  //
  // Every key is requested up front on every viewport. The old phone-only
  // three-row budget waited on an IntersectionObserver sentinel that did not
  // reliably attach after the rows landed, which is why phones and portrait
  // tablets stopped at "Top Movies in India".
  useEffect(() => {
    const controller = new AbortController();
    const pending = HOME_ROW_KEYS.filter((key) => !loadedKeys.current.has(key));
    if (!pending.length) return;
    for (const key of pending) loadedKeys.current.add(key);

    const addRow = (row: RowType) => {
      if (controller.signal.aborted || !row.items?.length) return;
      setRows((current) =>
        current.some((entry) => entry.key === row.key) ? current : [...current, row]
      );
    };

    const fetchRow = (key: (typeof HOME_ROW_KEYS)[number]) => {
      apiGet<RowType>(homeRowPath(key), controller.signal)
        .then(addRow)
        .catch(() => {
          // An empty/failed row simply stays absent; the rest of the page is fine,
          // and a later mount may ask for it again.
          if (!controller.signal.aborted) loadedKeys.current.delete(key);
        });
    };

    // One request for every row already at the edge, then only the gaps. A warm
    // location serves the whole home page in three requests (/api/home, the
    // hero-art batch and this one) instead of fourteen. A cold one behaves like
    // the old code plus one cheap manifest request.
    apiGet<HomeRowsBatch>("/api/home/rows/all", controller.signal)
      .then((batch) => {
        if (controller.signal.aborted) return;
        for (const key of pending) {
          const row = batch.rows?.[key];
          if (row) addRow(row);
          else fetchRow(key);
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        for (const key of pending) fetchRow(key);
      });

    return () => controller.abort();
  }, [attempt]);

  const layout = useMemo(() => {
    const byKey = new Map(rows.map((row) => [row.key, row]));
    const ordered = HOME_ROW_KEYS
      .map((key) => byKey.get(key))
      .filter((row): row is RowType => Boolean(row))
      .map((row) =>
        phone && row.items.length > PHONE_ROW_ITEMS
          ? { ...row, items: row.items.slice(0, PHONE_ROW_ITEMS) }
          : row
      );
    return {
      editors: ordered.find((row) => row.key === "editors"),
      main: ordered.filter((row) => row.key !== "editors"),
    };
  }, [rows, phone]);

  if (loading || !data || !hero.length) {
    if (!loading && (error || !data?.hero?.items?.length)) {
      return (
        <div className="container-rh flex min-h-[70vh] flex-col items-center justify-center py-24 text-center">
          <p className="eyebrow">Reelhouse</p>
          <h1 className="mt-2 font-display text-4xl uppercase tracking-wide text-white sm:text-5xl">
            The projector stalled
          </h1>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-muted">
            We could not load the catalogue. Check your connection and try again.
          </p>
          <button
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
            className="btn-primary mt-6"
          >
            Try again
          </button>
        </div>
      );
    }
    return (
      <div className="container-rh py-24">
        <div className="h-8 w-56 animate-pulse rounded bg-white/10" />
        <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, index) => (
            <div key={index} className="aspect-[2/3] animate-pulse rounded-lg bg-white/5" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="red-accent -mt-[var(--rh-nav-h)]">
        <Hero items={hero} />
      </div>

      {/* Fixed with the navbar, flush with its right corner. */}
      <DoomsdayPromo />

      <div className="red-accent relative z-10 mt-7 pb-10 sm:mt-8">
        <ContinueWatching />
        <MyShowsRail />
        <OttRow providers={data.providers} />
        <SafetyNotice />
        <MoreOnReelhouse />
        <MyFeedRow />

        {!data.live && (
          <div className="container-rh mb-8">
            <p className="rounded-xl border border-accent/25 bg-accent/10 px-4 py-2.5 text-sm text-accent/90">
              You&apos;re viewing the <strong className="font-semibold">built-in sample catalog</strong>.
              Add a free <code className="rounded bg-black/30 px-1">TMDB_API_KEY</code> to the Worker
              to load live movie &amp; TV data.
            </p>
          </div>
        )}

        {layout.main.map((row) => (
          <MediaRow
            key={row.key}
            row={row}
            eyebrow={ROW_EYEBROWS[row.key]}
            viewAllHref={row.key === "doomsday" ? "/doomsday" : undefined}
          />
        ))}

        {layout.editors && (
          <section aria-label="Discover" className="mt-4">
            <div className="container-rh">
              <p className="eyebrow">Discover</p>
              <div className="mt-1 flex items-center gap-4">
                <h2 className="font-display text-3xl uppercase tracking-wide text-text sm:text-4xl">
                  Movies
                </h2>
                <div className="h-px flex-1 bg-white/10" />
              </div>
            </div>
            <div className="mt-4">
              <MediaRow row={layout.editors} eyebrow="Editor's Choices" />
            </div>
          </section>
        )}

      </div>
    </>
  );
}
