"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import VideoPlayer from "@/components/player/VideoPlayer";
import { BackIcon } from "@/components/player/icons";
import PosterImage from "@/components/media/PosterImage";
import WatchDock from "@/components/playback/WatchDock";
import ServerPanel from "@/components/playback/ServerPanel";
import WatchDetails from "@/components/playback/WatchDetails";
import WatchEpisodes from "@/components/playback/WatchEpisodes";
import MoctaleInsightsLive from "@/components/reviews/MoctaleInsightsLive";
import { RecommendationsSection, TrailerSection } from "@/components/playback/WatchExtras";
import { formatRuntime, isLiveMediaType } from "@/lib/utils";
import type { EpisodeRef } from "@/lib/library";
import { markPlaybackStarted, progressKey, readProgress } from "@/lib/library";
import {
  expandTemplate,
  findCandidate,
  selectFallbackCandidate,
  selectInitialCandidate,
  switchableCandidates,
} from "@/lib/playback/manager";
import {
  createProgressRecorder,
  type ProgressRecorder,
} from "@/lib/playback/progress";
import { withResumePosition } from "@/lib/playback/resume";
import type { PlaybackFailure, PlaybackPlan } from "@/lib/playback/types";
import type { Episode, Media, MediaSummary, MediaType, Season } from "@/types";
import EmbedSurface from "./EmbedSurface";
import {
  FallbackNotice,
  PlaybackError,
  PlaybackLoading,
  PlaybackUnavailable,
} from "./PlaybackStates";
import ProviderSelector from "./ProviderSelector";

// ---------------------------------------------------------------------------
// Playback container — the surrounding playback experience.
//
// This owns everything that is NOT a provider's player: which provider is on
// screen, the provider selector, loading/error/fallback states, the movie/TV
// context, and progress. Selection itself is delegated to the Provider Manager
// (src/lib/playback/manager.ts), so the rules are unit-tested rather than
// scattered through this component.
//
// Two surfaces:
//   native — renders Reelhouse's own VideoPlayer, completely unchanged. This is
//            the built-in base surface, selected when no external provider is
//            configured, so playback behaves exactly as it always has.
//   embed  — frames a provider's own player (EmbedSurface). Reelhouse adds no
//            playback controls of its own on this surface.
//
// Provider-independence: the title, season, episode and saved position live here
// and in the library store — never inside a provider — so switching provider
// changes only who renders the picture.
// ---------------------------------------------------------------------------

function episodeTitle(seasons: Season[], s: number, e: number): string {
  const season = seasons.find((x) => x.seasonNumber === s);
  return (
    season?.episodes?.find((x) => x.episodeNumber === e)?.title ?? `Episode ${e}`
  );
}

/**
 * How long `ended` waits for a provider that names episodes to roll into the next
 * one itself before Reelhouse advances by reloading the frame. Videasy's own
 * auto-next is a viewer setting that is off by default, so the watch page's
 * autoplay toggle must still have a path to the next episode.
 */
const PROVIDER_ADVANCE_GRACE_MS = 4000;

/** Next episode within a season, rolling into the next season. */
function nextEpisodeOf(
  seasons: Season[],
  s: number,
  e: number
): { season: number; episode: number } | null {
  const si = seasons.findIndex((x) => x.seasonNumber === s);
  if (si < 0) return null;
  const season = seasons[si];
  const episodes = season.episodes ?? [];
  const ei = episodes.findIndex((x) => x.episodeNumber === e);

  // A loaded episode list is the exact answer: follow it, including the roll
  // into the next season's first episode.
  if (ei >= 0) {
    const next = episodes[ei + 1];
    if (next) return { season: next.seasonNumber, episode: next.episodeNumber };
    const after = seasons[si + 1]?.episodes?.[0];
    return after
      ? { season: after.seasonNumber, episode: after.episodeNumber }
      : null;
  }

  // The watch page ships season METADATA only — a season's episodes arrive from
  // /api/seasons after mount, and can still be in flight (or have failed) when
  // the viewer's player moves on. The episode count is metadata, so the episode
  // after this one is simply the next number. Without this, a provider's own
  // Next Episode left the URL and history on the episode it had just left.
  const count = season.episodeCount || 0;
  if (count && e >= count) {
    const after = seasons[si + 1];
    return after ? { season: after.seasonNumber, episode: 1 } : null;
  }
  return { season: s, episode: e + 1 };
}

/**
 * Current season/episode from the URL.
 *
 * The custom player rewrites `?s`/`?e` as the viewer moves through a series
 * (history.replaceState), so the URL — not this component's initial props — is
 * the truth when switching away from the native surface. Reading it keeps the
 * episode intact across a provider switch without touching any player file.
 */
function episodeFromUrl(fallback: { season: number; episode: number }): {
  season: number;
  episode: number;
} {
  if (typeof window === "undefined") return fallback;
  const params = new URLSearchParams(window.location.search);
  const s = Number(params.get("s"));
  const e = Number(params.get("e"));
  return {
    season: Number.isFinite(s) && s > 0 ? s : fallback.season,
    episode: Number.isFinite(e) && e > 0 ? e : fallback.episode,
  };
}

/**
 * What an embed frame is loaded with, and where its player should begin.
 * `startAt` is in seconds; null means "play from the beginning".
 */
interface EmbedTarget {
  season: number;
  episode: number;
  startAt: number | null;
}

export default function PlaybackContainer({
  type,
  media,
  detail = null,
  overview,
  runtime,
  seasons,
  plan,
  initialSeasonNumber,
  initialEpisodeNumber,
  initialSeconds,
  backHref,
}: {
  type: MediaType;
  media: MediaSummary;
  /** Full detail record (cast, tagline, recommendations) for the info section
      below the player. Optional so playback keeps working without it. */
  detail?: Media | null;
  overview?: string;
  runtime?: number;
  seasons: Season[];
  plan: PlaybackPlan;
  initialSeasonNumber?: number;
  initialEpisodeNumber?: number;
  initialSeconds?: number;
  backHref: string;
}) {
  // Anime carries a single synthesized "Episodes" season — episode-aware too.
  const hasEpisodes = type !== "movie" && seasons.length > 0;
  // F1 and cricket are live channels: no resumable history, and many servers
  // that should wrap rather than hide behind a horizontal rail.
  const isLiveChannel = isLiveMediaType(type);

  // Seasons arrive as metadata; episodes load per season (cached here) so a
  // 22-season show doesn't ship every episode in the page payload. Inline
  // episodes from the bundled catalog seed the cache directly.
  const [episodesBySeason, setEpisodesBySeason] = useState<
    Record<number, Episode[]>
  >(() =>
    Object.fromEntries(
      seasons.filter((sn) => sn.episodes).map((sn) => [sn.seasonNumber, sn.episodes!])
    )
  );
  const loadSeasonEpisodes = useCallback(
    async (sn: number): Promise<Episode[]> => {
      const cached = episodesBySeason[sn];
      if (cached) return cached;
      try {
        const res = await fetch(`/api/seasons/${media.tmdbId}/${sn}`);
        const data = (await res.json()) as { episodes?: Episode[] };
        const eps = data.episodes ?? [];
        setEpisodesBySeason((prev) => ({ ...prev, [sn]: eps }));
        return eps;
      } catch {
        return [];
      }
    },
    [episodesBySeason, media.tmdbId]
  );
  const seasonsWithEpisodes: Season[] = useMemo(
    () =>
      seasons.map((sn) => ({
        ...sn,
        episodes: episodesBySeason[sn.seasonNumber] ?? sn.episodes ?? [],
      })),
    [seasons, episodesBySeason]
  );

  const [selectedId, setSelectedId] = useState(
    () => selectInitialCandidate(plan.candidates, type)?.provider.id ?? ""
  );
  const [season, setSeason] = useState(initialSeasonNumber ?? 1);
  const [episode, setEpisode] = useState(initialEpisodeNumber ?? 1);

  // The TMDB id(s) an embed's messages may key their payload by. Anime players
  // mostly use the resolved TMDB twin, while a provider that keys by the slot's
  // own id uses the root id — both are passed, and stable across renders.
  const playingSeasonInfo = detail?.seasons?.find(
    (s) => s.seasonNumber === season
  );
  const embedTmdbId =
    playingSeasonInfo?.resolvedTmdbId ?? detail?.resolvedTmdbId ?? media.tmdbId;
  const embedMediaIds = useMemo(
    () => Array.from(new Set([media.tmdbId, embedTmdbId])),
    [media.tmdbId, embedTmdbId]
  );
  // The coordinates an embed frame should be LOADED with, plus the position its
  // player should start at. A provider that reports its own episode change is
  // already playing that episode, so the frame is deliberately not re-pointed at
  // it — that would reload the provider's player and restart playback. An
  // explicit selection (the rail, autoplay, a provider switch) does update this
  // and therefore reloads the frame at the chosen episode.
  //
  // Null until the client has read the library store: the resume position lives
  // in localStorage, so the server cannot know it. Rendering the frame only after
  // that read avoids a hydration mismatch AND a wasted first load at 0s that a
  // second, corrected src would immediately replace.
  const [embedTarget, setEmbedTarget] = useState<EmbedTarget | null>(null);

  // The episode actually playing, updated as soon as a signal names a new one —
  // not on the next render. Videasy emits `timeupdate` several times a second;
  // without this, two messages arriving before React commits would both look
  // like a change and retarget the recorder twice.
  const playingEpisodeRef = useRef({
    season: initialSeasonNumber ?? 1,
    episode: initialEpisodeNumber ?? 1,
  });

  // The episode the frame being REPLACED was playing. Reelhouse moves to another
  // episode by reloading the frame, and the outgoing frame can post a last
  // `timeupdate` while the new one is being created. Without this, that report
  // looked like the provider changing episode and dragged the recorder back —
  // overwriting the just-finished episode's completed position with the next
  // frame's opening seconds.
  const staleEpisodeRef = useRef<{ season: number; episode: number } | null>(null);
  /** The progress report paired with an ignored stale episode, if any. */
  const skipProgressRef = useRef(false);

  // Whether the CURRENT frame has ever named the episode it is playing. If it
  // has, a quick advance by the provider's own player must not be interrupted by
  // a frame reload — that would restart the episode it is already opening. If it
  // has NOT moved shortly after `ended`, Reelhouse's autoplay takes over (see
  // handleEnded): Videasy's own auto-next is a viewer setting that is off by
  // default, so the watch page's autoplay toggle still has to work.
  const providerTracksEpisodes = useRef(false);
  /** Pending Reelhouse autoplay-advance, cancelled if the provider moves first. */
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelAdvance = useCallback(() => {
    if (advanceTimer.current != null) {
      clearTimeout(advanceTimer.current);
      advanceTimer.current = null;
    }
  }, []);

  /**
   * Where the provider's player should start for an episode.
   *
   * The library store is the single source of truth: a saved record for the
   * exact media+episode is reused, unless the title was finished or the position
   * is too close to either end to be worth resuming (mirrors the built-in
   * player's own guard). Returns null when the player should begin at 0.
   */
  const savedStartAt = useCallback(
    (nextSeason: number, nextEpisode: number): number | null => {
      if (isLiveMediaType(type)) return null;
      const saved = readProgress(
        progressKey(
          media.id,
          hasEpisodes
            ? {
                seasonNumber: nextSeason,
                episodeNumber: nextEpisode,
                title: episodeTitle(seasonsWithEpisodes, nextSeason, nextEpisode),
              }
            : null
        )
      );
      if (!saved || saved.completed || saved.duration <= 0) return null;
      const endGuard = Math.min(15, saved.duration * 0.2);
      if (saved.position <= 5 || saved.duration - saved.position <= endGuard) {
        return null;
      }
      return Math.floor(saved.position);
    },
    [type, media.id, hasEpisodes, seasonsWithEpisodes]
  );

  // The season currently playing must always be loaded (episode titles,
  // autoplay-next, the episodes rail), plus one season ahead so the finale can
  // roll into the next season instead of stopping dead.
  useEffect(() => {
    if (!hasEpisodes) return;
    const index = seasons.findIndex((sn) => sn.seasonNumber === season);
    if (index < 0) return;
    if (!episodesBySeason[season]) void loadSeasonEpisodes(season);
    const ahead = seasons[index + 1]?.seasonNumber;
    if (ahead != null && !episodesBySeason[ahead]) void loadSeasonEpisodes(ahead);
  }, [season, hasEpisodes, seasons, episodesBySeason, loadSeasonEpisodes]);
  const [failure, setFailure] = useState<PlaybackFailure | null>(null);
  // Providers that already failed in this chain — never retried automatically,
  // which is what stops fallback from looping.
  const [attempted, setAttempted] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ from: string; to: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  // Stage element for the dock's Fullscreen control.
  const stageRef = useRef<HTMLDivElement>(null);
  const toggleStageFullscreen = useCallback(() => {
    const el = stageRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.().catch(() => undefined);
  }, []);
  // "Switch server" actions (amber row + dock More menu): scroll the servers
  // panel into view AND run the reference's border-attention pulse — a light
  // streak laps the panel border twice while the panel flashes a soft ring.
  // The class is removed once the animation settles so the next click can
  // restart it (matches the reference's add/remove timing).
  const focusServerPanel = useCallback(() => {
    const el = document.getElementById("server-list");
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    if (el) {
      el.classList.remove("ax-server-attention");
      void el.offsetWidth; // reflow so a rapid re-click restarts the run
      el.classList.add("ax-server-attention");
      window.setTimeout(() => el.classList.remove("ax-server-attention"), 2400);
    }
  }, []);
  const [autoplay, setAutoplay] = useState(true);
  // Theater mode: player stage expands past its 1180px column to the full
  // content width (reference watch-page "Theater" control).
  const [theater, setTheater] = useState(false);
  // A `?t=` deep link applies to the first mount only; after a provider switch the
  // saved position (which the switch must not reset) takes over.
  const [switched, setSwitched] = useState(false);

  const candidate = useMemo(
    () => findCandidate(plan.candidates, type, selectedId),
    [plan.candidates, type, selectedId]
  );
  const provider = candidate?.provider ?? null;

  // Resolve the first embed target on the client, once the library store can be
  // read. This is the only moment `?t=` applies: later episode selections resume
  // from that episode's own saved position. Rendering the frame only after this
  // effect avoids both a hydration mismatch and a wasted first load at 0s.
  useEffect(() => {
    if (candidate?.surface.kind !== "embed" || embedTarget) return;
    const startAt =
      initialSeconds != null && initialSeconds > 5
        ? Math.floor(initialSeconds)
        : savedStartAt(season, episode);
    setEmbedTarget({ season, episode, startAt });
  }, [
    candidate?.surface.kind,
    embedTarget,
    season,
    episode,
    initialSeconds,
    savedStartAt,
  ]);

  // Every load of a frame starts over: until that frame reports an episode, the
  // container owns autoplay (reload at the next episode when `ended` arrives).
  useEffect(() => {
    providerTracksEpisodes.current = false;
    cancelAdvance();
  }, [selectedId, embedTarget?.season, embedTarget?.episode, cancelAdvance]);

  // A pending advance must never fire after the player is gone.
  useEffect(() => cancelAdvance, [cancelAdvance]);

  // ------------------------------- progress --------------------------------
  // One sink, keyed by media/episode, for every embed provider. The native
  // surface keeps persisting progress inside the existing player (unchanged), so
  // it is intentionally NOT recorded twice here.
  const episodeRef: EpisodeRef | null = hasEpisodes
    ? { seasonNumber: season, episodeNumber: episode, title: episodeTitle(seasonsWithEpisodes, season, episode) }
    : null;

  const recorderRef = useRef<ProgressRecorder | null>(null);
  const surfaceKind = candidate?.surface.kind ?? null;
  // Embeds are observed through messages they actually send: a provider's own
  // documented adapter, or the namespaced Reelhouse bridge. Recording is on for
  // every embed because only what ARRIVED is ever written — a frame that reports
  // nothing produces no progress, while one that does (Videasy, VidLink,
  // VidNest, VidRift, the bridge) keeps the saved position real instead of
  // leaving every episode stuck at 0:00.
  const recordEnabled = candidate?.surface.kind === "embed" && provider !== null;

  useEffect(() => {
    // Handing the title to an external provider's player is the one thing
    // Reelhouse knows for certain about an embed surface: the provider owns the
    // controls, and only a provider with DOCUMENTED progress events ever reports
    // a position (recordEnabled). Recording the start here is what keeps watch
    // history provider-independent — no provider event is assumed or invented.
    // The built-in player marks its own start on `play`, where a real play event
    // exists, so it is deliberately not marked here. Live channels are embeds
    // with no title/episode history to record — writing one would pollute
    // Continue Watching with a channel that can never be resumed.
    if (surfaceKind === "embed" && !isLiveMediaType(type)) {
      markPlaybackStarted({ media, episode: episodeRef });
    }
    const recorder = createProgressRecorder({
      target: { media, episode: episodeRef },
      enabled: recordEnabled,
    });
    recorderRef.current = recorder;
    // Leaving the surface (switch, episode change, unmount) writes the last
    // known position before the recorder goes away.
    return () => {
      recorder.flush();
      recorderRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    media,
    recordEnabled,
    surfaceKind,
    episodeRef?.seasonNumber,
    episodeRef?.episodeNumber,
    episodeRef?.title,
  ]);

  // ------------------------------- selection -------------------------------

  const selectProvider = useCallback(
    (nextId: string) => {
      if (nextId === selectedId) return;
      // The native player owns episode navigation while it is on screen; recover
      // where the viewer actually is before handing over. A new provider's frame
      // must open at that episode, too.
      const current = hasEpisodes
        ? episodeFromUrl({ season, episode })
        : { season, episode };
      if (hasEpisodes) {
        setSeason(current.season);
        setEpisode(current.episode);
      }
      // The new frame opens at, and records, this episode.
      playingEpisodeRef.current = current;
      staleEpisodeRef.current = null;
      setEmbedTarget({
        season: current.season,
        episode: current.episode,
        startAt: savedStartAt(current.season, current.episode),
      });
      recorderRef.current?.flush();
      setSelectedId(nextId);
      setSwitched(true);
      setFailure(null);
      setNotice(null);
      // A deliberate choice starts a fresh chain.
      setAttempted([]);
    },
    [selectedId, hasEpisodes, season, episode, savedStartAt]
  );

  const handleFailure = useCallback(
    (next: PlaybackFailure) => {
      // Ignore anything from a surface that is no longer on screen.
      if (next.providerId !== selectedId) return;
      const from = provider;
      const fallback = selectFallbackCandidate(
        plan.candidates,
        type,
        next.providerId,
        attempted
      );
      if (fallback && from) {
        // Permitted only because the failing provider reports its own failures —
        // the manager enforces that, and the viewer is still told.
        setAttempted((prev) => [...prev, next.providerId]);
        // The fallback frame opens where the viewer actually is.
        setEmbedTarget({ season, episode, startAt: savedStartAt(season, episode) });
        setSelectedId(fallback.provider.id);
        setSwitched(true);
        setFailure(null);
        setNotice({ from: from.displayName, to: fallback.provider.displayName });
        return;
      }
      setFailure(next);
    },
    [selectedId, provider, plan.candidates, type, attempted, season, episode, savedStartAt]
  );

  /** Next provider for the manual "switch" action in the error state. */
  const manualAlternative = useMemo(() => {
    const switchable = switchableCandidates(plan.candidates, type);
    return switchable.find((c) => c.provider.id !== selectedId) ?? null;
  }, [plan.candidates, type, selectedId]);

  const selectEpisode = useCallback(
    (nextSeason: number, nextEpisode: number) => {
      if (nextSeason === season && nextEpisode === episode) return;
      // The frame currently mounted is now stale; anything it still posts must
      // not be mistaken for where the viewer now is.
      staleEpisodeRef.current = { season, episode };
      playingEpisodeRef.current = { season: nextSeason, episode: nextEpisode };
      setSeason(nextSeason);
      setEpisode(nextEpisode);
      setFailure(null);
      recorderRef.current?.retarget({
        media,
        episode: {
          seasonNumber: nextSeason,
          episodeNumber: nextEpisode,
          title: episodeTitle(seasonsWithEpisodes, nextSeason, nextEpisode),
        },
      });
      // Mirror what the custom player does, so the URL stays the shared source of
      // truth for the current episode across a provider switch.
      window.history.replaceState(
        null,
        "",
        `/watch/${type}/${media.tmdbId}?s=${nextSeason}&e=${nextEpisode}`
      );
      // An explicit choice reloads an embed frame at the chosen episode, from
      // that episode's own saved position (never the outgoing one's).
      setEmbedTarget({
        season: nextSeason,
        episode: nextEpisode,
        startAt: savedStartAt(nextSeason, nextEpisode),
      });
    },
    [season, episode, media, type, seasonsWithEpisodes, savedStartAt]
  );

  /**
   * The native player moved itself to another episode (Next, autoplay, the
   * player's own episode drawer). Follow it, so the container's episode — and
   * with it watch history, the URL and the embed URLs — describes what is
   * actually playing instead of the episode the page was opened with.
   */
  const handlePlayerEpisodeChange = useCallback(
    (nextSeason: number, nextEpisode: number) => {
      // The native player moved playback itself; the URL and any later embed
      // switch must agree with it.
      playingEpisodeRef.current = { season: nextSeason, episode: nextEpisode };
      setSeason(nextSeason);
      setEpisode(nextEpisode);
    },
    []
  );

  /**
   * Follow an episode change the PROVIDER made: history, the URL and the rail
   * move with it, but the frame is left alone — the provider is already playing
   * that episode, so re-keying the src would reload it and restart from 0.
   */
  const followProviderEpisode = useCallback(
    (nextSeason: number, nextEpisode: number) => {
      const playing = playingEpisodeRef.current;
      if (playing.season === nextSeason && playing.episode === nextEpisode) return;
      // It moved on its own: the graceful `ended` advance must not fire.
      cancelAdvance();
      playingEpisodeRef.current = { season: nextSeason, episode: nextEpisode };
      setSeason(nextSeason);
      setEpisode(nextEpisode);
      setFailure(null);
      recorderRef.current?.retarget({
        media,
        episode: {
          seasonNumber: nextSeason,
          episodeNumber: nextEpisode,
          title: episodeTitle(seasonsWithEpisodes, nextSeason, nextEpisode),
        },
      });
      try {
        window.history.replaceState(
          null,
          "",
          `/watch/${type}/${media.tmdbId}?s=${nextSeason}&e=${nextEpisode}`
        );
      } catch {
        /* ignore */
      }
    },
    [media, type, seasonsWithEpisodes, cancelAdvance]
  );

  /**
   * A hosted provider's own player moved to another episode (documented bridge
   * message). Reelhouse cannot see inside the frame, so this is the only signal
   * that its Next button was used: follow it in history, the URL and the rail,
   * but leave the frame where it is — the provider is already playing that
   * episode, so re-keying the src would reload it and restart from 0.
   */
  const handleProviderEpisode = useCallback(
    (nextSeason: number, nextEpisode: number) => {
      if (!hasEpisodes || isLiveMediaType(type)) return;
      // A report from the frame that a selection is replacing: it describes the
      // episode just left, not a provider-driven change.
      const stale = staleEpisodeRef.current;
      if (stale && stale.season === nextSeason && stale.episode === nextEpisode) {
        // Skip the position that travels with this episode report (EmbedSurface
        // calls onEpisode immediately before onProgress), then let the next
        // frame's reports through.
        skipProgressRef.current = true;
        queueMicrotask(() => {
          skipProgressRef.current = false;
        });
        return;
      }
      staleEpisodeRef.current = null;
      // Any report that names coordinates means the provider tracks episodes —
      // including the first report for the episode already on screen, which is
      // what lets `ended` give the provider first refusal on the next episode.
      providerTracksEpisodes.current = true;
      followProviderEpisode(nextSeason, nextEpisode);
    },
    [hasEpisodes, type, followProviderEpisode]
  );

  /** An embed provider reported the item finished. */
  const handleEnded = useCallback(() => {
    recorderRef.current?.ended();
    if (!autoplay || !hasEpisodes) return;
    const next = nextEpisodeOf(seasonsWithEpisodes, season, episode);
    if (!next) return;

    // A provider that names episodes may roll into the next one itself. Give it
    // a moment to do so (its report cancels this timer); only if it stays on the
    // finished episode does Reelhouse reload the frame at the next one. Videasy's
    // auto-next is a viewer setting and off by default, so the watch page's own
    // autoplay toggle must still work.
    if (!providerTracksEpisodes.current) {
      selectEpisode(next.season, next.episode);
      return;
    }
    cancelAdvance();
    const from = playingEpisodeRef.current;
    advanceTimer.current = setTimeout(() => {
      advanceTimer.current = null;
      const playing = playingEpisodeRef.current;
      if (playing.season !== from.season || playing.episode !== from.episode) return;
      selectEpisode(next.season, next.episode);
    }, PROVIDER_ADVANCE_GRACE_MS);
  }, [
    autoplay,
    hasEpisodes,
    seasonsWithEpisodes,
    season,
    episode,
    selectEpisode,
    cancelAdvance,
  ]);

  // -------------------------------- render ---------------------------------

  if (!candidate || !provider) {
    return (
      <div className="fixed inset-0 z-50 bg-black text-text">
        <PlaybackUnavailable mediaType={type} />
        <div className="absolute left-3 top-3 sm:left-5">
          <BackButton href={backHref} />
        </div>
      </div>
    );
  }

  const selector =
    plan.providers.length > 0 ? (
      <ProviderSelector
        providers={plan.providers}
        selectedId={selectedId}
        onSelect={selectProvider}
      />
    ) : null;

  const nativeSurface =
    candidate.surface.kind === "native" ? candidate.surface : null;
  const embedSurface =
    candidate.surface.kind === "embed" ? candidate.surface : null;
  // Only a server-built plan sets this (the sanitized cricket proxy); ordinary
  // providers keep the unsandboxed frame they have always had.
  const embedSandbox =
    candidate.surface.kind === "embed" ? candidate.surface.sandbox : undefined;
  // Origins the provider may report progress from. F1 and cricket plans omit
  // this; the embed surface then allows only the loaded URL's own origin (the
  // same-origin sanitizer for cricket).
  const embedAllowedOrigins =
    candidate.surface.kind === "embed"
      ? candidate.surface.allowedOrigins
      : undefined;
  const isNative = nativeSurface !== null;
  const contextLabel = hasEpisodes
    ? `${media.title} · S${season}:E${episode}`
    : media.title;
  // The episode after this one, when there is one. Drives the dock's own Next
  // control — the only way to move a silent hosted player on while keeping the
  // URL, watch history and the episode rail together.
  const nextUp =
    hasEpisodes && !isLiveChannel
      ? nextEpisodeOf(seasonsWithEpisodes, season, episode)
      : null;

  const noticeNode = notice ? (
    <div className="fixed left-1/2 top-16 z-[70] -translate-x-1/2">
      <FallbackNotice
        fromName={notice.from}
        toName={notice.to}
        onDismiss={() => setNotice(null)}
      />
    </div>
  ) : null;

  // ---- shared watch-page layout (reference replica, REA-verified) ----
  // Expanded embed URL per provider id — feeds the ServerPanel's live
  // reachability probe (each provider's origin gets a no-cors ping).
  // Anime chains: the season being played aggregates its own AniList entry,
  // so {anilistId} templates address that entry (vidy.st's path is per-entry
  // and episode-numbered within it).
  const playAnilistId = playingSeasonInfo?.anilistId ?? media.tmdbId;
  const playTmdbId = embedTmdbId;

  // The URL the frame is loaded with. The episode is the target the frame was
  // pointed at (not necessarily the provider's current one — it may have moved
  // itself), and the start position is appended only for providers that document
  // a resume parameter.
  const embedSrc =
    embedSurface && embedTarget
      ? withResumePosition(
          expandTemplate(embedSurface.urlTemplate, {
            id: type === "anime" ? playAnilistId : media.tmdbId,
            tmdbId: playTmdbId,
            ...(hasEpisodes
              ? { season: embedTarget.season, episode: embedTarget.episode }
              : type === "anime"
                ? { episode: 1 }
                : {}),
          }),
          embedTarget.startAt
        )
      : null;

  const embedUrls: Record<string, string> = {};
  for (const c of plan.candidates) {
    if (c.surface.kind === "embed") {
      embedUrls[c.provider.id] = expandTemplate(c.surface.urlTemplate, {
        id: type === "anime" ? playAnilistId : media.tmdbId,
        tmdbId: playTmdbId,
        ...(hasEpisodes
          ? { season, episode }
          : type === "anime"
            ? // Anime movie: the player path is episode-numbered — the movie
              // is its own episode 1.
              { episode: 1 }
            : {}),
      });
    }
  }

  return (
    <div className="relative min-h-[100dvh] bg-bg text-text -mt-[var(--rh-nav-h)]">
      {/* Fixed, blurred backdrop wash (reference: fixed scaled backdrop img) */}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <PosterImage
          src={media.backdropUrl}
          title={media.title}
          type={media.type}
          variant="backdrop"
          className="absolute inset-0 h-full w-full scale-110 object-cover opacity-40 blur-3xl"
          // Fixed, blurred page wash — only the colour survives the blur.
          sizes="600px"
        />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(0,0,0,0.35),rgba(0,0,0,0.85)_55%,#000_100%)]" />
      </div>

      {/* Floating back chip (reference geometry: left-3 top-1, sm:left-6 sm:top-4) */}
      <div className="fixed left-[max(0.75rem,env(safe-area-inset-left))] top-[max(0.25rem,env(safe-area-inset-top))] z-[60] sm:left-6 sm:top-4">
        <BackButton href={backHref} />
      </div>

      <div className="relative z-10 mx-auto max-w-[1700px] px-4 pt-[calc(4rem_+_env(safe-area-inset-top))] sm:pt-6 md:px-8">
        {/* Player column: glow mask + stage + dock + switch row */}
        <div className="relative px-1">
          {/* Glow behind the stage (reference: radial mask + blur-64 backdrop) */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 overflow-hidden"
            style={{
              maskImage:
                "radial-gradient(60% 56%, rgb(0, 0, 0) 28%, rgba(0, 0, 0, 0.5) 58%, rgba(0, 0, 0, 0) 82%)",
              WebkitMaskImage:
                "radial-gradient(60% 56%, rgb(0, 0, 0) 28%, rgba(0, 0, 0, 0.5) 58%, rgba(0, 0, 0, 0) 82%)",
            }}
          >
            <PosterImage
              src={media.backdropUrl}
              title={media.title}
              type={media.type}
              variant="backdrop"
              className="h-full w-full scale-125 object-cover blur-[64px]"
              sizes="600px"
            />
          </div>

          <div className="relative flex flex-col items-center px-2 pb-0 pt-10 sm:pt-14 md:px-8 md:pt-20">
            {/* Stage (reference: max-w-1180, aspect-video, rounded top only) */}
            <div
              ref={stageRef}
              className={`relative aspect-video w-full overflow-hidden rounded-2xl rounded-b-none border border-b-0 border-white/[0.09] bg-black shadow-[0_60px_160px_-24px_rgba(0,0,0,0.98),0_28px_70px_-12px_rgba(0,0,0,0.85)] ${
                theater ? "" : "max-w-[1180px]"
              }`}
            >
              {isNative ? (
                <VideoPlayer
                  // Remounting per provider keeps the player's own lifecycle intact
                  // (it re-reads saved progress on mount) instead of mutating it.
                  key={`native:${selectedId}`}
                  embedded
                  type={type}
                  media={media}
                  overview={overview}
                  runtime={runtime}
                  // Loaded per season (the page ships metadata only), so the
                  // player gets real episode titles, Next/autoplay and the
                  // per-episode progress keys it needs.
                  seasons={seasonsWithEpisodes}
                  servers={nativeSurface.servers}
                  initialSeasonNumber={season}
                  initialEpisodeNumber={episode}
                  initialSeconds={switched ? undefined : initialSeconds}
                  backHref={backHref}
                  onEpisodeChange={handlePlayerEpisodeChange}
                />
              ) : (
                <>
                  {failure ? (
                    <PlaybackError
                      providerName={provider.displayName}
                      detail={failure.detail}
                      onRetry={() => {
                        // Retry at the episode currently playing, not the one the
                        // frame was originally opened with — and at the position
                        // already recorded for it.
                        setEmbedTarget({
                          season,
                          episode,
                          startAt: savedStartAt(season, episode),
                        });
                        setFailure(null);
                        setReloadKey((k) => k + 1);
                      }}
                      onSwitch={
                        manualAlternative
                          ? () => selectProvider(manualAlternative.provider.id)
                          : undefined
                      }
                      nextProviderName={manualAlternative?.provider.displayName}
                    />
                  ) : embedTarget && embedSrc ? (
                    <EmbedSurface
                      provider={provider}
                      src={embedSrc}
                      title={`${provider.displayName} player — ${contextLabel}`}
                      reloadKey={reloadKey}
                      sandbox={embedSandbox}
                      allowedOrigins={embedAllowedOrigins}
                      mediaIds={embedMediaIds}
                      mediaType={type === "movie" ? "movie" : "tv"}
                      onProgress={(seconds, duration) => {
                        // Belongs to the frame an episode switch is replacing.
                        if (skipProgressRef.current) {
                          skipProgressRef.current = false;
                          return;
                        }
                        recorderRef.current?.report({ seconds, duration });
                      }}
                      onEpisode={handleProviderEpisode}
                      onEnded={handleEnded}
                      onFailure={handleFailure}
                    />
                  ) : (
                    // The saved position is read from the library store on the
                    // client; the frame waits for that read so its very first
                    // load already starts at the saved time.
                    <PlaybackLoading providerName={provider.displayName} />
                  )}
                </>
              )}
            </div>

            {/* Control dock joined under the stage (reference anatomy) */}
            <div className={`relative z-[2] w-full ${theater ? "" : "max-w-[1180px]"}`}>
              <WatchDock
                media={media}
                theater={theater}
                season={season}
                episode={episode}
                onToggleTheater={() => setTheater((v) => !v)}
                onFullscreen={toggleStageFullscreen}
                onNotPlaying={focusServerPanel}
                onNextEpisode={
                  !isNative && nextUp
                    ? () => selectEpisode(nextUp.season, nextUp.episode)
                    : undefined
                }
              />
              {/* "Not playing? Switch server" — its own right-aligned row under
                  the dock (reference: mt-3 justify-end, amber). */}
              <div className="mt-3 flex w-full items-center justify-end px-1">
                <button
                  type="button"
                  onClick={focusServerPanel}
                  className="group inline-flex items-center gap-2 text-[12px] text-amber-400/75 transition-colors hover:text-amber-300"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="12" x2="12" y1="8" y2="12" />
                    <line x1="12" x2="12.01" y1="16" y2="16" />
                  </svg>
                  <span>
                    Not playing?{" "}
                    {/* Reference: the link text itself is the brighter amber
                        (amber-300), constant — only the underline is hover-only. */}
                    <span className="font-semibold text-amber-300 underline-offset-2 group-hover:underline">
                      Switch server
                    </span>
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {noticeNode}

        {/* Servers panel (reference: full container width, mt-3 px-1) */}
        <div className="mt-3 px-1 pb-16">
          {plan.providers.length > 0 && (
            <ServerPanel
              providers={plan.providers}
              selectedId={selectedId}
              onSelect={selectProvider}
              embedUrls={embedUrls}
              // Live channels carry many servers — wrap them onto multiple
              // rows instead of hiding most behind a horizontal rail. Their
              // speed test is deferred so the 100 KB measurement never competes
              // with the stream at startup; the Test button still works.
              wrap={isLiveChannel}
              autoTestSpeed={!isLiveChannel}
            />
          )}

          {/* Episodes (TV only, reference position: directly below the
              servers panel) */}
          {hasEpisodes && (
            <WatchEpisodes
              seasons={seasonsWithEpisodes}
              season={season}
              episode={episode}
              onSelectEpisode={selectEpisode}
              media={media}
              loadSeasonEpisodes={loadSeasonEpisodes}
            />
          )}

          {/* Details card (reference: mt-3 px-1, full width glass) */}
          {detail && (
            <div className="mt-3">
              <WatchDetails
                detail={detail}
                seasonInfo={hasEpisodes ? `S${season} · E${episode}` : undefined}
              />
            </div>
          )}

          {/* Community Vibe Chart, Moctale Meter and most-liked reviews
              (detail-page layout, watch placement directly under details).
              Fetched after the player paints: this route is rendered per
              request, and waiting on the Moctale scrape here delayed the
              player itself. Renders nothing until the snapshot exists. */}
          <MoctaleInsightsLive
            type={type}
            tmdbId={media.tmdbId}
            surface="watch"
          />
        </div>
      </div>

      {/* Trailer + recommendations (reference: second container, py-10) */}
      {detail && (
        <div className="relative z-10 mx-auto max-w-[1700px] px-4 py-10 md:px-8">
          {detail.trailerKey && (
            <TrailerSection trailerKey={detail.trailerKey} trailerName={detail.trailerName} />
          )}
          <RecommendationsSection title={detail.title} items={detail.recommendations ?? []} />
        </div>
      )}

      {/* TV watch page: the reference has no episode drawer/button — episode
          selection happens from the series detail page, and the native player
          keeps its own next-episode flow when it is the surface. */}
    </div>
  );
}

function BackButton({ href }: { href: string }) {
  return (
    <Link
      href={href}
      aria-label="Back"
      className="group inline-flex cursor-pointer select-none items-center gap-2 rounded-[11px] border border-white/[0.09] bg-[hsl(150_3%_12%)] py-2.5 pl-2.5 pr-3.5 text-[13px] font-semibold text-foreground shadow-[0_10px_28px_-10px_rgba(0,0,0,0.9)] transition-colors hover:bg-[hsl(150_3%_16%)] sm:py-2"
    >
      <BackIcon size={18} className="text-[hsl(150_3%_62%)] transition-transform duration-200 group-hover:-translate-x-0.5" />
      Back
    </Link>
  );
}
