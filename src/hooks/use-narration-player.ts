import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';

import { describeError } from '@/lib/api/errors';
import { narrationApi } from '@/lib/api/narration';
import { resumeAt } from '@/lib/narration/format';

const SAVE_EVERY_MS = 10_000;
/** Ask for a new link this long before the old one expires. */
const RENEW_BEFORE_MS = 60_000;

type Options = {
  articleId: string;
  /** Finished audio to play; null while there is none. */
  audio: { positionSeconds: number; durationSeconds: number | null } | null;
  title: string;
  artist: string;
  speed: number;
};

/**
 * Plays an article's finished narration. The link is short-lived, so it is fetched on first Play and
 * renewed before it expires (carrying on from the same second). The listening place is saved every
 * few seconds, on pause and on leaving, so the web resumes from it. Lives as long as the reader
 * does; with background audio on, it keeps playing with the screen off and shows lock-screen controls.
 */
export function useNarrationPlayer({ articleId, audio, title, artist, speed }: Options) {
  const player = useAudioPlayer(null, { updateInterval: 500 });
  const status = useAudioPlayerStatus(player);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loaded = useRef(false);
  // Mirrors `loaded` for rendering and effects that must re-run once audio exists.
  const [started, setStarted] = useState(false);
  const expiresAt = useRef(0);

  // Everything the timers need, read at fire time.
  const latest = useRef({ articleId, speed, title, artist, status, audio });
  useEffect(() => {
    latest.current = { articleId, speed, title, artist, status, audio };
  });

  const save = useCallback(() => {
    const { articleId: id, status: s } = latest.current;
    if (loaded.current && s.currentTime > 0) void narrationApi.savePosition(id, Math.floor(s.currentTime)).catch(() => undefined);
  }, []);

  /** (Re)load the audio from a fresh link, landing on `at` seconds. */
  const load = useCallback(
    async (at: number, autoplay: boolean) => {
      const { url, expiresAt: until } = await narrationApi.audio(latest.current.articleId);
      expiresAt.current = until;
      player.replace({ uri: url });
      loaded.current = true;
      setStarted(true);
      player.setPlaybackRate(latest.current.speed);
      if (at > 0) await player.seekTo(at);
      if (autoplay) player.play();
    },
    [player],
  );

  const play = useCallback(async () => {
    setError(null);
    if (loaded.current) return player.play();
    setLoading(true);
    try {
      await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
      const { audio: a } = latest.current;
      await load(resumeAt(a?.positionSeconds ?? 0, a?.durationSeconds ?? null), true);
      player.setActiveForLockScreen(true, { title: latest.current.title, artist: latest.current.artist });
    } catch (e) {
      setError(describeError(e, "Couldn't load the audio."));
    } finally {
      setLoading(false);
    }
  }, [player, load]);

  const pause = useCallback(() => {
    player.pause();
    save();
  }, [player, save]);

  const skip = useCallback(
    (delta: number) => {
      const { status: s } = latest.current;
      const max = s.duration > 0 ? s.duration : Infinity;
      void player.seekTo(Math.max(0, Math.min(max, s.currentTime + delta)));
    },
    [player],
  );

  const seek = useCallback((seconds: number) => void player.seekTo(Math.max(0, seconds)), [player]);

  // Speed changes apply to the loaded audio at once.
  useEffect(() => {
    if (loaded.current) player.setPlaybackRate(speed);
  }, [speed, player]);

  // Save the place every few seconds while playing, and once when playback stops.
  const playing = status.playing;
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(save, SAVE_EVERY_MS);
    return () => {
      clearInterval(timer);
      save();
    };
  }, [playing, save]);

  // Renew the link before it lapses, carrying on from where it is.
  useEffect(() => {
    if (!started) return;
    const wait = Math.max(5_000, expiresAt.current - Date.now() - RENEW_BEFORE_MS);
    const timer = setTimeout(() => {
      const { status: s } = latest.current;
      void load(s.currentTime, s.playing).catch(() => undefined);
    }, wait);
    return () => clearTimeout(timer);
    // Re-armed whenever a link was just fetched (loading flips) or playback starts/stops.
  }, [started, loading, playing, load]);

  // Leaving the reader ends playback and keeps the place.
  useEffect(
    () => () => {
      if (loaded.current) {
        save();
        player.pause();
        player.clearLockScreenControls();
      }
    },
    [player, save],
  );

  return {
    play,
    pause,
    skip,
    seek,
    loading,
    error: error ?? status.error,
    playing: status.playing,
    started,
    time: status.currentTime,
    duration: status.duration > 0 ? status.duration : (audio?.durationSeconds ?? 0),
    buffering: status.isBuffering,
  };
}
