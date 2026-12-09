// ---------------------------------------------------------------------------
// Search route (/search?q=).
// ---------------------------------------------------------------------------
import SearchClient from "@/components/search/SearchClient";
import { useSearchParams } from "next/navigation";
import { usePageTitle } from "../lib/page-title";

export function SearchPage() {
  const params = useSearchParams();
  const query = params.get("q") ?? "";
  usePageTitle(query ? `Search Results for ${query} | REELHOUSE` : "Search | REELHOUSE");
  return <SearchClient initialQuery={query} />;
}
