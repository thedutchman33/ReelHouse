import type { Metadata } from "next";
import BrowseView from "@/components/browse/BrowseServerView";

// ISR: the shell (genre/year options + provider list) refreshes every six
// hours; the results grid is fetched client-side from /api/browse, which is
// edge-cached for the same window.
export const revalidate = 21600;

export const metadata: Metadata = { title: "Browse" };

export default function BrowsePage() {
  return (
    <BrowseView
      type="all"
      title="Browse"
      subtitle="Films and series together - filter by type, genre, decade, age rating, language and more."
    />
  );
}
