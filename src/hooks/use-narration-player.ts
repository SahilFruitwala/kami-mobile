import { load, pause, play, skip, useNarrationStore, type NarrationSource, type NarrationTrack, type PlayableAudio } from '@/lib/narration/player';

/**
 * The app-wide player as seen from one article. Other audio may be loaded, and playing: then this
 * shows the article's own saved place, and takes over only when Play is pressed.
 */
export function useNarrationPlayer(track: NarrationTrack, view: PlayableAudio, source: NarrationSource) {
  const store = useNarrationStore();
  const mine = store.articleId === track.articleId && store.source === source && store.version === view.createdAt;
  return {
    /** Loaded here, so skipping works. */
    mine,
    playing: mine && store.playing,
    loading: mine && store.loading,
    time: mine ? store.time : view.positionSeconds,
    duration: mine ? store.duration : (view.durationSeconds ?? 0),
    error: store.error?.articleId === track.articleId ? store.error.message : null,
    play: () => (mine ? play() : void load(track, view, source)),
    pause,
    skip,
  };
}
