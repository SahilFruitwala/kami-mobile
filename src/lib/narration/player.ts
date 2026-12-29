import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import { create } from 'zustand';

import { describeError } from '@/lib/api/errors';
import { narrationApi, type NarrationView } from '@/lib/api/narration';
import { setProgress } from '@/lib/db/items';
import { usePrefs } from '@/lib/prefs';
import { queryClient } from '@/lib/query-client';
import { storage } from '@/lib/storage';

import { resumeAt } from './format';
import { narrationKeys } from './keys';
import { dropPhoneAudio, phoneAudio, phoneAudioLink, savePhonePosition, setPhoneAccount } from './phone';

/**
 * The app-wide narration player: one store and one audio player, so listening continues while the
 * reader moves around KAMI. The reader's Listen sheet and the mini player are both views over this
 * store. Mirrors web `src/lib/narration-player.ts` — keep in sync, except for the phone's own voice,
 * which only the app has.
 */

const SAVE_EVERY_MS = 10_000;
/** Ask for a new link this long before the old one expires. */
const RENEW_BEFORE_MS = 60_000;
/** After an early renewal that could not reach the server, with the old link still playing. */
const RENEW_RETRY_MS = 30_000;
/** Losing the source can report as a pause just before the error. */
const DROP_MS = 2_000;
/** Just after play(), a report of "not playing" while it buffers is only the start-up. */
const START_MS = 1_000;
const LAST_KEY = 'kami.narration.last';

/** What the player needs to know about an article, so it can outlive the reader. */
export type NarrationTrack = { articleId: string; title: string; byline: string; siteName: string; heroImage: string | null };

export const trackOf = (item: { id: string; title: string; author: string; siteName: string; heroImage: string | null }): NarrationTrack => ({
  articleId: item.id,
  title: item.title,
  byline: item.author || item.siteName,
  siteName: item.siteName,
  heroImage: item.heroImage,
});

/** Made by the server, or on this phone by its own voice (`phone.ts`). */
export type NarrationSource = 'server' | 'phone';

type PlayerState = {
  articleId: string | null;
  source: NarrationSource;
  /** `createdAt` of the loaded audio; a re-created narration reloads. */
  version: number | null;
  title: string;
  /** Asked to play: stays true while buffering and while an expired link is renewed. */
  playing: boolean;
  /** Fetching or opening the audio. */
  loading: boolean;
  time: number;
  duration: number;
  /** The last thing that went wrong, kept after the player gives up on the article. */
  error: { articleId: string; message: string } | null;
  /** The unfinished article last listened to on this device by the signed-in account. */
  last: string | null;
};

const IDLE = { articleId: null, source: 'server', version: null, title: '', playing: false, loading: false, time: 0, duration: 0 } satisfies Partial<PlayerState>;

export const useNarrationStore = create<PlayerState>(() => ({ ...IDLE, error: null, last: null }));

const set = useNarrationStore.setState;
const get = useNarrationStore.getState;

let audio: AudioPlayer | null = null;
let track: NarrationTrack | null = null;
let account: string | null = null;
/** What `last` was listened to in. */
let lastSource: NarrationSource = 'server';
/** Bumped whenever what is being loaded changes, so late answers are dropped. */
let token = 0;
/** Waiting for a link; the player still holds the old source, or none. */
let fetching = false;
/** A new source was handed over and isn't ready: its status isn't the listener's doing. */
let switching = false;
/** The ready source is being moved to its place. */
let placing = false;
/** The source in use came from a renewal: if it fails too, stop rather than ask for ever. */
let renewing = false;
/** The source is dead; the store still has the place. */
let failed = false;
/** This article's audio has been open, so `time` is a real listening place. */
let opened = false;
let ended = false;
/** Play as soon as the source is ready. */
let resume = false;
let restoreAt = 0;
let renewAt = Infinity;
let savedAt = 0;
let droppedAt = 0;
let startedAt = 0;
let onLockScreen = false;

function ensureAudio(): AudioPlayer {
  if (!audio) {
    audio = createAudioPlayer(null, { updateInterval: 500 });
    audio.addListener('playbackStatusUpdate', onStatus);
    usePrefs.subscribe((now, before) => {
      if (now.prefs.narrationSpeed !== before.prefs.narrationSpeed) audio?.setPlaybackRate(now.prefs.narrationSpeed);
    });
  }
  return audio;
}

/* ---------- the listening place ---------- */

function savePosition() {
  const { articleId, source, version, time } = get();
  if (!articleId || !opened) return;
  savedAt = Date.now();
  const positionSeconds = Math.floor(time);
  if (source === 'phone') return savePhonePosition(articleId, version ?? 0, positionSeconds);
  void narrationApi.savePosition(articleId, positionSeconds).catch(() => undefined);
  // The reader resumes from its cached copy when it opens again.
  queryClient.setQueryData<NarrationView | null>(narrationKeys.article(articleId), (v) => (v && v.createdAt === version ? { ...v, positionSeconds } : v));
}

/** The app is leaving the foreground: it may not come back. */
export function saveOnLeave() {
  if (get().playing) savePosition();
}

function setLast(articleId: string | null) {
  const { last, source } = get();
  if (articleId === last && (!articleId || source === lastSource)) return;
  if (!articleId) storage.removeItem(LAST_KEY);
  else if (account) {
    storage.setItem(LAST_KEY, JSON.stringify({ userId: account, articleId, source }));
    lastSource = source;
  } else return;
  set({ last: articleId });
}

function readLast(userId: string): string | null {
  try {
    const saved = JSON.parse(storage.getItem(LAST_KEY) ?? 'null') as { userId?: unknown; articleId?: unknown; source?: unknown } | null;
    lastSource = saved?.source === 'phone' ? 'phone' : 'server';
    return saved?.userId === userId && typeof saved.articleId === 'string' ? saved.articleId : null;
  } catch {
    return null;
  }
}

/** Whose device this is now (null: signed out). Playback and the last article belong to one account. */
export function setAccount(userId: string | null) {
  if (userId === account && userId !== null) return;
  // Not saved: the session that could save it has ended, or is someone else's.
  stop();
  account = userId;
  setPhoneAccount(userId);
  const last = userId ? readLast(userId) : null;
  if (!last) storage.removeItem(LAST_KEY);
  set({ last, error: null });
}

/* ---------- controls ---------- */

export type PlayableAudio = Pick<NarrationView, 'createdAt' | 'positionSeconds' | 'durationSeconds'>;

/** A link to the audio. Only the server's expire. */
const linkTo = async (articleId: string, source: NarrationSource) => (source === 'phone' ? phoneAudioLink(articleId) : narrationApi.audio(articleId));

/** Play an article's finished audio from its saved place. Audio already loaded just carries on. */
export async function load(next: NarrationTrack, view: PlayableAudio, source: NarrationSource = 'server'): Promise<void> {
  const cur = get();
  if (cur.articleId === next.articleId && cur.source === source && cur.version === view.createdAt) return play();
  // Moving to another article keeps the place in the one being left. Re-created audio starts over.
  if (cur.articleId && (cur.articleId !== next.articleId || cur.source !== source)) savePosition();
  reset();
  const mine = token;
  track = next;
  resume = true;
  restoreAt = resumeAt(view.positionSeconds, view.durationSeconds);
  set({ ...IDLE, articleId: next.articleId, source, version: view.createdAt, title: next.title, loading: true, time: restoreAt, duration: view.durationSeconds ?? 0, error: null });
  fetching = true;
  try {
    const [link] = await Promise.all([
      linkTo(next.articleId, source),
      setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }),
    ]);
    if (mine === token) setSource(link);
  } catch (e) {
    if (mine !== token) return;
    stop();
    set({ error: { articleId: next.articleId, message: describeError(e, 'Could not load the audio.') } });
  }
}

/** Play the article's narration if it still has finished audio. False means open the reader instead. */
export async function resumeArticle(next: NarrationTrack): Promise<boolean> {
  if (lastSource === 'phone' && get().last === next.articleId) {
    const audio = phoneAudio(next.articleId);
    if (audio) await load(next, audio, 'phone');
    else setLast(null);
    return audio !== null;
  }
  try {
    const view = await narrationApi.get(next.articleId);
    if (view?.state === 'ready') {
      await load(next, view);
      return true;
    }
    if (get().last === next.articleId) setLast(null);
  } catch {
    // offline, or a server without narration: the reader says so
  }
  return false;
}

export function play() {
  if (!get().articleId) return;
  resume = true;
  if (get().error) set({ error: null });
  if (fetching || switching) return;
  // The link lapsed or stopped loading while paused: this tap is the listener trying again.
  if (failed || Date.now() >= renewAt) void renew();
  else start();
}

export function pause() {
  resume = false;
  audio?.pause();
  paused();
}

export const toggle = () => (get().playing ? pause() : play());

export function seek(seconds: number) {
  const { articleId, duration, playing } = get();
  if (!articleId || !opened) return;
  const time = Math.max(0, duration > 0 ? Math.min(duration, seconds) : seconds);
  ended = false;
  set({ time });
  if (switching) restoreAt = time;
  else if (!failed) void audio?.seekTo(time).catch(() => undefined);
  // While playing, the regular save covers it.
  if (!playing) savePosition();
}

export const skip = (delta: number) => seek(get().time + delta);

/** Stop, keep the place, and forget the article (the audio itself is untouched). */
export function close() {
  savePosition();
  stop();
}

/** The article was deleted: stop if it is the one loaded, and forget it. */
export function forgetArticle(articleId: string) {
  if (get().articleId === articleId) stop();
  if (get().last === articleId) setLast(null);
  dropPhoneAudio(articleId);
}

/** The article's server-made audio was deleted. The phone's own is untouched. */
export function forgetAudio(articleId: string) {
  if (get().articleId === articleId && get().source === 'server') stop();
  if (get().last === articleId && lastSource === 'server') setLast(null);
}

/** The audio is being made again: the loaded copy is gone from the server, and so is its listening place. */
export function dropReplaced(articleId: string, view: Pick<NarrationView, 'createdAt' | 'state'>) {
  const cur = get();
  if (cur.articleId === articleId && cur.source === 'server' && (cur.version !== view.createdAt || view.state !== 'ready')) stop();
}

/* ---------- playback ---------- */

function reset() {
  token++;
  fetching = switching = placing = renewing = failed = opened = ended = resume = false;
  restoreAt = savedAt = droppedAt = 0;
  renewAt = Infinity;
  track = null;
  // Last: what this makes the player report no longer counts as the listener pausing.
  if (audio) {
    audio.pause();
    audio.muted = false;
  }
}

function stop() {
  reset();
  if (onLockScreen) audio?.setActiveForLockScreen(false);
  onLockScreen = false;
  if (get().articleId) set(IDLE);
}

function start() {
  const { articleId } = get();
  if (!audio || !articleId) return;
  if (ended) {
    ended = false;
    set({ time: 0 });
    void audio.seekTo(0).catch(() => undefined);
  }
  startedAt = Date.now();
  try {
    audio.play();
  } catch (e) {
    // iOS refuses while something like a phone call holds the audio session.
    set({ error: { articleId, message: describeError(e, 'Could not play the audio.') } });
    return paused();
  }
  started();
}

function started() {
  const { articleId, playing } = get();
  if (playing) return;
  savedAt = Date.now();
  set({ playing: true });
  setLast(articleId);
}

function paused() {
  if (!get().playing) return;
  set({ playing: false });
  savePosition();
}

function setSource({ url, expiresAt }: { url: string; expiresAt: number }) {
  const player = ensureAudio();
  const left = expiresAt - Date.now();
  // Short links are renewed halfway; with a clock so far off that the link looks expired, wait for the error.
  renewAt = left > 0 ? Date.now() + Math.max(left - RENEW_BEFORE_MS, left / 2) : Infinity;
  fetching = false;
  switching = true;
  placing = false;
  // A playing player starts the new source by itself, from 0. Pausing it first would hand the audio
  // session to another app, which can't be taken back from the background.
  if (player.playing) player.muted = true;
  player.replace({ uri: url });
}

/** The new source can play: move to the place, then carry on. */
async function ready() {
  const player = audio;
  if (!player || placing) return;
  placing = true;
  const mine = token;
  player.setPlaybackRate(usePrefs.getState().prefs.narrationSpeed);
  let at = 0;
  // Again if the listener moved the place meanwhile.
  while (at !== restoreAt) {
    at = restoreAt;
    await player.seekTo(at).catch(() => undefined);
    if (mine !== token) return;
  }
  placing = switching = renewing = failed = false;
  opened = true;
  player.muted = false;
  set({ loading: false, time: restoreAt, ...(player.duration > 0 ? { duration: player.duration } : null) });
  if (resume) {
    showOnLockScreen(player);
    start();
  } else player.pause();
}

/**
 * expo-audio on iOS adds another set of button handlers on every activation, so the player stays
 * active from one article to the next and only the text changes.
 */
function showOnLockScreen(player: AudioPlayer) {
  if (!track) return;
  const { title, byline, siteName, heroImage } = track;
  const metadata = { title, artist: byline, albumTitle: siteName || 'KAMI', artworkUrl: heroImage && /^https:/i.test(heroImage) ? heroImage : undefined };
  if (onLockScreen) player.updateLockScreenMetadata(metadata);
  // Until its length is known, audio passes for a live stream unless told otherwise.
  else player.setActiveForLockScreen(true, metadata, { isLiveStream: false });
  onLockScreen = true;
}

/** Get a fresh link and carry on from the same place. Audio that still plays keeps playing until it arrives. */
async function renew() {
  const { articleId, source } = get();
  if (!articleId) return;
  const mine = ++token;
  renewing = fetching = true;
  if (!get().playing || failed) set({ loading: true });
  try {
    const link = await linkTo(articleId, source);
    if (mine !== token) return;
    restoreAt = ended ? 0 : get().time;
    ended = false;
    setSource(link);
  } catch {
    if (mine !== token) return;
    fetching = false;
    if (failed) return giveUp();
    // The old link hasn't failed: use what it has.
    renewing = false;
    renewAt = Date.now() + RENEW_RETRY_MS;
    set({ loading: false });
    if (resume && !get().playing) start();
  }
}

/** Stop trying, keeping the place; play() tries once more. */
function giveUp() {
  const { articleId } = get();
  token++;
  fetching = switching = placing = renewing = resume = false;
  failed = true;
  if (audio) audio.muted = false;
  set({ loading: false, playing: false, error: articleId ? { articleId, message: 'The audio stopped loading. Try again in a moment.' } : null });
}

function onError() {
  if (fetching) {
    failed = true;
    return set({ loading: true });
  }
  if (failed && !switching) return;
  failed = true;
  // The fresh link failed too: asking for another would go round for ever.
  if (renewing) return giveUp();
  if (!switching) resume = get().playing || Date.now() - droppedAt < DROP_MS;
  switching = false;
  void renew();
}

function onStatus(s: AudioStatus) {
  if (!audio || !get().articleId) return;
  if (s.error) return onError();
  if (switching) {
    // Reports from the old source can still arrive, so the player itself is asked too.
    if (s.isLoaded && audio.isLoaded) void ready();
    return;
  }
  if (failed || !opened) return;

  if (s.didJustFinish) {
    if (!ended) onEnded(s);
    return;
  }
  // A dead player may report 0 before its error; it never moves there by itself.
  if (s.isLoaded && (s.currentTime > 0 || s.playing)) set({ time: s.currentTime, ...(s.duration > 0 ? { duration: s.duration } : null) });
  // Asked to play, even if waiting for data. `playing` is read live: a report sent just before a tap is out of date.
  if (audio.playing || s.timeControlStatus === 'waitingToPlayAtSpecifiedRate' || (s.isBuffering && (s.playing || Date.now() - startedAt < START_MS))) {
    started();
    if (Date.now() - savedAt >= SAVE_EVERY_MS) savePosition();
    if (!fetching && Date.now() >= renewAt) {
      resume = true;
      void renew();
    }
  } else if (get().playing) {
    // Paused from the lock screen, headphones or a call.
    resume = false;
    droppedAt = Date.now();
    paused();
  }
}

function onEnded(s: AudioStatus) {
  const { articleId, duration, time } = get();
  ended = true;
  resume = false;
  set({ time: s.duration || duration || time });
  if (get().playing) paused();
  else savePosition();
  // Android would otherwise start again by itself on the next seek.
  audio?.pause();
  if (!articleId) return;
  setLast(null);
  void setProgress(articleId, 1).catch(() => undefined);
}
