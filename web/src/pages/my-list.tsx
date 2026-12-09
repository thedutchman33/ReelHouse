// ---------------------------------------------------------------------------
// My List route (/my-list, /my-list/:collection).
// ---------------------------------------------------------------------------
import MyListHub from "@/components/library/MyListHub";
import { useApi } from "../lib/api";

export function MyListPage({ collection }: { collection?: string }) {
  const active = collection ?? "watchlist";
  const { data } = useApi<{ weekCount: number }>("/api/release-week");
  return (
    <div className="red-accent">
      <MyListHub
        key={active}
        activeCollection={active}
        weekCount={data?.weekCount ?? 0}
      />
    </div>
  );
}
