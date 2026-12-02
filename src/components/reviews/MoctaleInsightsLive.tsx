"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import type { MoctaleSnapshot } from "@/lib/moctale";
import type { MediaType } from "@/types";

// The watch page's Moctale card, fetched after the player has painted.
//
// The watch route is rendered per request (it reads ?s/?e/?t), so awaiting the
// Moctale scrape there put ~0.8–1.1s in front of the player on a cold cache.
// The card is below the player, so it can arrive later: the server route no
// longer touches Moctale, this asks /api/moctale/snapshot (CDN-cached, backed
// by the server's hourly snapshot cache) and renders nothing until the
// snapshot exists — byte-for-byte the same "not on Moctale" state that already
// existed, so the surrounding layout never shifts.
//
// The insights component itself (charts + meter) is imported on demand: it is
// only ever mounted once a snapshot has actually arrived, so its JS stays out
// of the watch route's initial bundle.
const MoctaleInsights = dynamic(() => import("./MoctaleInsights"), {
  ssr: false,
});

export default function MoctaleInsightsLive({
  type,
  tmdbId,
  surface = "watch",
}: {
  type: MediaType;
  tmdbId: number;
  surface?: "detail" | "watch";
}) {
  const [snapshot, setSnapshot] = useState<MoctaleSnapshot | null>(null);
  // Moctale only indexes films, series and anime — the live channels never
  // reach this component, and the API rejects them anyway.
  const supported = type === "movie" || type === "tv" || type === "anime";

  useEffect(() => {
    if (!supported) return;
    let cancelled = false;
    const query = new URLSearchParams({ type, id: String(tmdbId) });
    fetch(`/api/moctale/snapshot?${query}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: MoctaleSnapshot | null) => {
        if (!cancelled) setSnapshot(data);
      })
      // A failed lookup means the card does not render — the same outcome as a
      // title Moctale has no page for.
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [supported, type, tmdbId]);

  if (!supported || !snapshot) return null;
  return <MoctaleInsights snapshot={snapshot} surface={surface} />;
}
