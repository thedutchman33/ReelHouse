// ---------------------------------------------------------------------------
// Detail route (/movie/:id, /tv/:id, /anime/:id).
//
// The Moctale snapshot is requested in parallel with the title instead of after
// it. Both endpoints key on type + id, so serialising them only added one round
// trip on mobile; the snapshot still renders below the fold when it arrives.
// ---------------------------------------------------------------------------
import DetailContent from "@/components/detail/DetailContent";
import type { Media } from "@/types";
import { useApi } from "../lib/api";
import { usePageTitle } from "../lib/page-title";
import { DetailSkeleton } from "../components/RouteSkeleton";
import { NotFoundView } from "./misc";

export function DetailPage({ type, id }: { type: string; id: string }) {
  const { data, error, loading } = useApi<Media>(`/api/media/${type}/${id}`);
  usePageTitle(data ? `${data.title} | REELHOUSE` : null);
  // A separate, slow scrape on purpose: the detail page used to await it during
  // SSR (~1.1s cold), which is exactly the latency this migration removes. It
  // fills in below the fold once it arrives.
  const { data: moctale } = useApi<Parameters<typeof DetailContent>[0]["moctale"]>(
    `/api/moctale/snapshot?type=${type}&id=${id}`
  );
  if (loading) return <DetailSkeleton />;
  if (error || !data) return <NotFoundView />;
  return (
    <div className="red-accent">
      <DetailContent media={data} moctale={moctale ?? null} />
    </div>
  );
}
