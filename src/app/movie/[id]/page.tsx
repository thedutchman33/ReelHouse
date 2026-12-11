import type { Metadata } from "next";
import { notFound } from "next/navigation";
import DetailContent from "@/components/detail/DetailContent";
import { getMoctaleSnapshot } from "@/lib/moctale-server";
import { getMediaDetail, getPopularDetailIds } from "@/lib/tmdb";

// ISR: TMDB data moves on TMDB's clock — revalidate in the background,
// serve the cached page from the CDN edge (the reference's 25ms TTFB).
export const revalidate = 21600;

// Required for the revalidate above to do anything: a dynamic segment without
// generateStaticParams is rendered per request. These ids are prerendered at
// build; every other title is generated on demand and then cached.
export async function generateStaticParams() {
  const ids = await getPopularDetailIds("movie");
  return ids.map((id) => ({ id: String(id) }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const media = await getMediaDetail("movie", Number(id));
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

export default async function MoviePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tmdbId = Number(id);
  if (!Number.isFinite(tmdbId)) notFound();

  const media = await getMediaDetail("movie", tmdbId);
  if (!media) notFound();
  const moctale = await getMoctaleSnapshot(media);

  return (
    <div className="red-accent">
      <DetailContent media={media} moctale={moctale} />
    </div>
  );
}
