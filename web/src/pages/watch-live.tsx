// ---------------------------------------------------------------------------
// Live channels (/watch/f1, /watch/cricket).
// ---------------------------------------------------------------------------
import PlaybackContainer from "@/components/playback/PlaybackContainer";
import { placeholderArt } from "@/lib/utils";
import type { MediaSummary, PlaybackServer } from "@/types";
import { useApi } from "../lib/api";
import { usePageTitle } from "../lib/page-title";

export function WatchLivePage({ kind }: { kind: "f1" | "cricket" }) {
  const { data } = useApi<{ plan: { servers: PlaybackServer[] }; preconnect: string | null }>(
    `/api/live-plan?kind=${kind}`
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
        plan={data.plan as never}
        backHref={`/${kind}`}
      />
    </>
  );
}
