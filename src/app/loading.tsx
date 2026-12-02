import { GridSkeleton, Skeleton } from "@/components/common/Skeleton";

// Root loading boundary — the fallback for every route that does not ship its
// own loading.tsx: /movies, /tv-shows, /anime, /games, /f1, /cricket, /ott,
// /trailers, /calendar, /my-list, /whats-new, /notifications, /settings, /revibe
// and the legal pages. Without it a tap on the navbar held the previous page on
// screen until the server answered, which is the "frozen for a second" feeling.
// A nested loading.tsx still wins inside its own segment (movie/tv/anime
// detail, watch, search, ott/[id]), so those keep their tailored skeletons.
//
// Intentionally shape-neutral: it borrows the app's own shimmer so it reads as
// the same loading language, and it is only ever on screen for a navigation
// that has not been prefetched/cached.
export default function Loading() {
  return (
    <div className="container-rh py-8">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-3 h-9 w-64 max-w-[60%]" />
      <Skeleton className="mt-2 h-4 w-80 max-w-[70%]" />
      <div className="mt-8">
        <GridSkeleton count={12} />
      </div>
    </div>
  );
}
