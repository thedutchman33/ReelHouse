import type { Metadata } from "next";
import { notFound } from "next/navigation";
import DetailContent from "@/components/detail/DetailContent";
import { getMoctaleSnapshot } from "@/lib/moctale-server";
import { getMediaDetail } from "@/lib/tmdb";
import { anilistTrending } from "@/lib/anilist";

// Anime detail — AniList-backed (the id in the URL is an AniList id, not a
// TMDB one). Same DetailContent implementation as movie/tv detail pages; the
// recommendations it renders are also AniList entries, so the section
// context holds end to end.

// ISR: AniList detail (artwork, streaming-episode thumbnails, recs) refreshes
// every six hours; the page serves from the CDN edge like movie/tv detail.
export const revalidate = 21600;

// Required for the revalidate above to do anything (see movie/[id]/page.tsx).
// Anime ids are AniList ids; trending is the closest equivalent of TMDB's
// popular list. A build-time AniList outage just leaves the list empty.
export async function generateStaticParams() {
  const trending = await anilistTrending(8).catch(() => []);
  return trending.map((media) => ({ id: String(media.tmdbId) }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const tmdbId = Number(id);
  if (!Number.isFinite(tmdbId)) return { title: "Not found" };
  const media = await getMediaDetail("anime", tmdbId);
  if (!media) return { title: "Not found" };
  return {
    title: media.title,
    description: media.overview?.slice(0, 160),
    openGraph: {
      title: media.title,
      description: media.overview?.slice(0, 200),
      images: media.backdropUrl ? [media.backdropUrl] : undefined,
    },
  };
}

export default async function AnimeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const anilistId = Number(id);
  if (!Number.isFinite(anilistId)) notFound();

  const media = await getMediaDetail("anime", anilistId);
  if (!media) notFound();
  const moctale = await getMoctaleSnapshot(media);

  return (
    <div className="red-accent">
      <DetailContent media={media} moctale={moctale} />
    </div>
  );
}
