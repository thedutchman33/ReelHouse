// ---------------------------------------------------------------------------
// Live channels (/watch/f1, /watch/cricket).
// ---------------------------------------------------------------------------
import PlaybackContainer from "@/components/playback/PlaybackContainer";
import { placeholderArt } from "@/lib/utils";
import type { MediaSummary } from "@/types";
import type { PlaybackPlan } from "@/lib/playback/types";
import { useApi } from "../lib/api";
import { usePageTitle } from "../lib/page-title";

/**
 * The plan is the Servers picker, so an edit to a server catalogue must show up
 * almost immediately. The Worker serves it with a five-second window; this caps
 * the client's own 60-second session cache at the same five seconds instead of
 * letting an open tab keep the previous list.
 */
const LIVE_PLAN_MAX_AGE_MS = 5_000;

export function WatchLivePage({ kind }: { kind: "f1" | "cricket" }) {
  const { data } = useApi<{ plan: PlaybackPlan; preconnect: string | null }>(
    `/api/live-plan?kind=${kind}`,
    0,
    LIVE_PLAN_MAX_AGE_MS
  );

  const title = kind === "f1" ? "Formula 1 Live" : "Cricket Live";
  usePageTitle(`${title} Watch | REELHOUSE`);
  const media: MediaSummary = {
    id: kind === "f1" ? "f1-live" : "cricket-live",
    tmdbId: 0,
    type: kind,
    title,
    posterUrl: placeholderArt({ title, type: kind }),
    backdropUrl: placeholderArt({ title, type: kind, variant: "backdrop" }),
    genres: [kind === "f1" ? "Motorsport" : "Cricket"],
    overview:
      kind === "f1"
        ? "Live Formula 1 coverage. Choose a server below to start watching."
        : "Live cricket coverage. Choose a server below to start watching.",
  };

  if (!data) {
    return (
      <div className="container-rh py-24">
        <div className="aspect-video w-full animate-pulse rounded-xl bg-white/5" />
      </div>
    );
  }

  return (
    <>
      {data.preconnect && (
        <>
          <link rel="preconnect" href={data.preconnect} />
          <link rel="dns-prefetch" href={data.preconnect} />
        </>
      )}
      <PlaybackContainer
        type={kind}
        media={media}
        seasons={[]}
        plan={data.plan}
        backHref={`/${kind}`}
      />
    </>
  );
}
