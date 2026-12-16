import type { Metadata } from "next";
import BrowseView from "@/components/browse/BrowseServerView";

// ISR: the shell (genre/year options + provider list) refreshes every six
// hours; the results grid is fetched client-side from /api/browse, which is
// edge-cached for the same window.
export const revalidate = 21600;

export const metadata: Metadata = { title: "Anime" };

export default function AnimePage() {
  return (
    <BrowseView
      type="anime"
      title="Anime"
      subtitle="Japanese animation - films and series together, filter by genre, decade and sort order."
    />
  );
}
