"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getMessageAdapter } from "@/lib/playback/adapters";
import type { PlaybackSignal } from "@/lib/playback/adapters";
import type { PlaybackFailure, ProviderDescriptor } from "@/lib/playback/types";
import { PlaybackLoading } from "./PlaybackStates";

// ---------------------------------------------------------------------------
// Embed surface — hosts an external provider's own player.
//
// Reelhouse renders the CONTAINER and nothing else: the frame, the loading state
// and the error path. Play/pause, seek, volume, quality, fullscreen, subtitles
// and picture-in-picture all belong to the provider's player inside the frame,
// and are deliberately not reproduced here.
//
// Everything Reelhouse learns from the provider arrives as a postMessage, and is
// accepted only when BOTH checks pass:
//
//   1. it came from THIS frame's window — one embed must never be able to speak
//      for another; and
//   2. its origin is in the provider's allowlist (mirroring how 7reels pins its
//      player hosts). The server derives that list from the provider's own
//      templates plus documented redirect hosts, so a provider that redirects
//      (`vidfast.vc` → `vidfast.pro`, `vidy.st` → `videasy.to`) keeps working
//      while an unrelated origin cannot inject progress at all.
//
// The payload is then translated by that provider's adapter; a provider with no
// documented events has no adapter, so its messages are ignored entirely rather
// than guessed at.
// ---------------------------------------------------------------------------

/** How long to wait for the frame's document to load before calling it failed. */
const LOAD_TIMEOUT_MS = 15000;

export default function EmbedSurface({
  provider,
  src,
  title,
  reloadKey = 0,
  sandbox,
  allowedOrigins,
  mediaIds,
  mediaType,
  onReady,
  onProgress,
  onEpisode,
  onEnded,
  onFailure,
}: {
  provider: ProviderDescriptor;
  /** Fully expanded provider URL. */
  src: string;
  /** Accessible name for the frame. */
  title: string;
  /** Bump to force the frame to reload (retry). */
  reloadKey?: number;
  /**
   * Optional sandbox policy from the plan. Unset for ordinary providers so
   * their players keep working exactly as before; the cricket proxy sets
   * `allow-scripts allow-same-origin` — no popups, modals, forms, downloads or
   * top navigation, but a real origin so encrypted streams can use EME.
   */
  sandbox?: string;
  /**
   * Origins the frame may post from, supplied by the server-built plan. When
   * omitted, only the loaded URL's own origin (or this page's origin, for a
   * same-origin src) is accepted.
   */
  allowedOrigins?: string[];
  /** TMDB id(s) the frame addresses — lets a keyed message find its title. */
  mediaIds?: number[];
  /** The endpoint's media type (anime players use the TV endpoints). */
  mediaType?: "movie" | "tv";
  onReady?: () => void;
  onProgress?: (seconds: number, duration: number) => void;
  /** The provider's own player advanced to another episode. */
  onEpisode?: (season: number, episode: number) => void;
  onEnded?: () => void;
  onFailure?: (failure: PlaybackFailure) => void;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  // When the current document was mounted. MEDIA_DATA older than this describes
  // an earlier session, not the playback this frame is here to report.
  const mountedAtRef = useRef(Date.now());
  const [loading, setLoading] = useState(true);
  // Whether the current attempt got as far as a loaded document — read by the
  // load-timeout, which must not fire for a frame that is already up.
  const loadedRef = useRef(false);

  // Callbacks live in a ref so the message listener is installed once per
  // provider/src rather than on every parent render.
  const handlers = useRef({
    onReady,
    onProgress,
    onEpisode,
    onEnded,
    onFailure,
  });
  handlers.current = {
    onReady,
    onProgress,
    onEpisode,
    onEnded,
    onFailure,
  };

  const providerId = provider.id;

  // The origin allowlist for progress messages. The plan supplies the provider
  // catalogue's hosts and documented redirect origins; the loaded URL's own
  // origin and — for the same-origin cricket proxy or embed fixture — this
  // page's origin are always included as well.
  const allowedOriginSet = useMemo(() => {
    const origins = new Set<string>(allowedOrigins ?? []);
    if (typeof window !== "undefined") {
      if (src.startsWith("/")) {
        origins.add(window.location.origin);
      } else {
        try {
          origins.add(new URL(src).origin);
        } catch {
          // A malformed src is reported by the frame's own load error.
        }
      }
    }
    return origins;
  }, [allowedOrigins, src]);

  const markLoaded = useCallback(() => {
    loadedRef.current = true;
    setLoading(false);
  }, []);

  // Reset the loading state whenever the frame is (re)pointed or retried.
  useEffect(() => {
    loadedRef.current = false;
    mountedAtRef.current = Date.now();
    setLoading(true);
  }, [src, reloadKey]);

  const applySignal = useCallback(
    (signal: PlaybackSignal) => {
      const h = handlers.current;
      switch (signal.kind) {
        case "ready":
          markLoaded();
          h.onReady?.();
          break;
        case "progress":
          // A provider that names the episode in its progress report is telling
          // us its own Next button moved on. Retarget history BEFORE the write so
          // the position lands on the episode actually playing.
          if (signal.season != null && signal.episode != null) {
            h.onEpisode?.(signal.season, signal.episode);
          }
          h.onProgress?.(signal.seconds, signal.duration);
          break;
        case "episode":
          h.onEpisode?.(signal.season, signal.episode);
          break;
        case "ended":
          h.onEnded?.();
          break;
        case "failure":
          h.onFailure?.({
            providerId,
            reason: signal.reason,
            detail: signal.detail,
          });
          break;
      }
    },
    [providerId]
  );

  useEffect(() => {
    const adapter = getMessageAdapter(providerId, src);
    if (!adapter) return; // No documented events → consume nothing.

    const onMessage = (event: MessageEvent) => {
      // Pin every message to THIS frame's window: one embed can never speak for
      // another, and an unrelated page/tab cannot speak for this frame at all.
      const frame = frameRef.current;
      if (!frame || event.source !== frame.contentWindow) return;
      // …and pin the sender to the provider's allowlist. The window check alone
      // would accept a provider that navigated its frame to any third-party page
      // and then reported progress from it.
      if (!allowedOriginSet.has(event.origin)) return;
      const signal = adapter(event.data, {
        mediaIds,
        mediaType,
        mountedAt: mountedAtRef.current,
      });
      if (signal) applySignal(signal);
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [providerId, src, mediaIds, mediaType, applySignal, allowedOriginSet]);

  // A frame whose document never loads is a real failure; the manager still
  // decides whether that may switch providers automatically.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (loadedRef.current) return;
      handlers.current.onFailure?.({
        providerId,
        reason: "timeout",
        detail: "The provider did not respond in time.",
      });
    }, LOAD_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [providerId, src, reloadKey]);

  return (
    <div className="absolute inset-0 bg-black">
      <iframe
        // Re-keying on src/reloadKey gives a clean document per attempt instead
        // of a same-frame navigation that would linger in history.
        key={`${src}#${reloadKey}`}
        ref={frameRef}
        src={src}
        title={title}
        className="h-full w-full border-0"
        // The provider's player needs these to function; nothing here grants it
        // access to Reelhouse itself. Wildcards are REQUIRED for cross-origin
        // embeds (reference syntax): a bare `fullscreen` token leaves
        // document.fullscreenEnabled false inside the frame, so the embed's
        // own fullscreen button silently does nothing.
        allow="encrypted-media; fullscreen *; autoplay *; picture-in-picture *"
        allowFullScreen
        sandbox={sandbox}
        referrerPolicy="strict-origin-when-cross-origin"
        onLoad={markLoaded}
        onError={() =>
          handlers.current.onFailure?.({
            providerId,
            reason: "load-error",
            detail: "The provider's player failed to load.",
          })
        }
      />
      {loading && <PlaybackLoading providerName={provider.displayName} />}
    </div>
  );
}
