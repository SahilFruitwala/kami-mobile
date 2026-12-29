import * as audioModule from 'expo-audio';

import { narrationApi, type NarrationView } from '@/lib/api/narration';
import { setProgress } from '@/lib/db/items';
import { narrationKeys } from '@/lib/narration/keys';
import * as player from '@/lib/narration/player';
import { usePrefs } from '@/lib/prefs';
import { queryClient } from '@/lib/query-client';
import { storage } from '@/lib/storage';

jest.mock('@/lib/storage', () => {
  const mem = new Map<string, string>();
  return {
    storage: {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
    },
  };
});
jest.mock('@/lib/db/items', () => ({ setProgress: jest.fn(async () => undefined) }));
jest.mock('@/lib/api/narration', () => ({ narrationApi: { audio: jest.fn(), get: jest.fn(), savePosition: jest.fn(async () => undefined) } }));

/** Stands in for the native player: reports only what it is told to, as the real one does. */
jest.mock('expo-audio', () => {
  let listener: (s: object) => void = () => undefined;
  const fake: Record<string, unknown> & { report: (extra?: object) => void } = {
    playing: false,
    muted: false,
    isLoaded: false,
    currentTime: 0,
    duration: 0,
    uri: '',
    addListener: (_: string, fn: typeof listener) => (listener = fn),
    play: jest.fn(() => {
      fake.playing = true;
      fake.report();
    }),
    pause: jest.fn(() => {
      fake.playing = false;
      fake.report();
    }),
    replace: jest.fn((source: { uri: string }) => Object.assign(fake, { uri: source.uri, isLoaded: false, currentTime: 0 })),
    seekTo: jest.fn(async (s: number) => void (fake.currentTime = s)),
    setPlaybackRate: jest.fn(),
    setActiveForLockScreen: jest.fn(),
    updateLockScreenMetadata: jest.fn(),
    report: (extra: object = {}) =>
      listener({
        playing: fake.playing,
        isLoaded: fake.isLoaded,
        isBuffering: false,
        currentTime: fake.currentTime,
        duration: fake.duration,
        timeControlStatus: fake.playing ? 'playing' : 'paused',
        didJustFinish: false,
        error: null,
        ...extra,
      }),
  };
  return { createAudioPlayer: () => fake, setAudioModeAsync: jest.fn(async () => undefined), fake };
});

type Fake = {
  playing: boolean;
  muted: boolean;
  isLoaded: boolean;
  currentTime: number;
  duration: number;
  uri: string;
  report: (extra?: object) => void;
} & Record<'play' | 'pause' | 'replace' | 'seekTo' | 'setPlaybackRate' | 'setActiveForLockScreen' | 'updateLockScreenMetadata', jest.Mock>;

const { fake } = audioModule as unknown as { fake: Fake };
const api = jest.mocked(narrationApi);
const state = () => player.useNarrationStore.getState();
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};
const track = (id: string) => ({ articleId: id, title: `Title ${id}`, byline: 'Ana', siteName: 'Site', heroImage: null });
const view = (over: Partial<NarrationView> = {}) => ({ createdAt: 1, positionSeconds: 40, durationSeconds: 600, state: 'ready', ...over }) as NarrationView;

const MINUTE = 60_000;
let now = 1_000_000;
let links = 0;

/** The native player has opened the source. */
const open = async () => {
  Object.assign(fake, { isLoaded: true, duration: 600 });
  fake.report();
  await settle();
};
const fail = async () => {
  Object.assign(fake, { isLoaded: false, playing: false, currentTime: 0 });
  fake.report({ error: 'gone' });
  await settle();
};
const playTo = (seconds: number) => {
  fake.currentTime = seconds;
  fake.report();
};
const start = async (id = 'a', v = view()) => {
  await player.load(track(id), v);
  await open();
};

beforeEach(async () => {
  player.setAccount(null);
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  jest.clearAllMocks();
  api.audio.mockImplementation(async () => ({ url: `https://r2.test/${++links}`, expiresAt: now + 15 * MINUTE }));
  player.setAccount('user-1');
});

describe('narration player', () => {
  it('resumes from the saved place, at the chosen speed, once the audio is open', async () => {
    usePrefs.getState().setPrefs({ narrationSpeed: 1.5 });
    await player.load(track('a'), view());
    expect(state()).toMatchObject({ articleId: 'a', loading: true, playing: false, time: 40 });
    expect(fake.play).not.toHaveBeenCalled();
    await open();
    expect(fake.seekTo).toHaveBeenCalledWith(40);
    expect(fake.setPlaybackRate).toHaveBeenCalledWith(1.5);
    expect(state()).toMatchObject({ loading: false, playing: true, time: 40 });
    usePrefs.getState().setPrefs({ narrationSpeed: 1 });
    expect(fake.setPlaybackRate).toHaveBeenLastCalledWith(1);
  });

  it('starts a finished piece over', async () => {
    await start('a', view({ positionSeconds: 598 }));
    expect(fake.currentTime).toBe(0);
    expect(state()).toMatchObject({ playing: true, time: 0 });
  });

  it('saves every ten seconds, on pause, and on leaving the app only while playing', async () => {
    await start();
    playTo(45);
    expect(api.savePosition).not.toHaveBeenCalled();
    now += 10_000;
    playTo(50.7);
    expect(api.savePosition).toHaveBeenLastCalledWith('a', 50);
    playTo(51);
    expect(api.savePosition).toHaveBeenCalledTimes(1);
    player.saveOnLeave();
    expect(api.savePosition).toHaveBeenCalledTimes(2);
    playTo(52);
    player.pause();
    expect(state().playing).toBe(false);
    expect(api.savePosition).toHaveBeenLastCalledWith('a', 52);
    expect(api.savePosition).toHaveBeenCalledTimes(3);
    player.saveOnLeave();
    expect(api.savePosition).toHaveBeenCalledTimes(3);
  });

  it('keeps the reader’s cached copy at the new place', async () => {
    queryClient.setQueryData(narrationKeys.article('a'), view());
    await start();
    playTo(120);
    player.close();
    expect(queryClient.getQueryData(narrationKeys.article('a'))).toMatchObject({ positionSeconds: 120 });
    queryClient.clear();
  });

  it('follows a pause and play from the lock screen, and ignores out-of-date reports', async () => {
    await start();
    fake.playing = false;
    fake.report();
    expect(state().playing).toBe(false);
    fake.playing = true;
    fake.report();
    expect(state().playing).toBe(true);
    player.pause();
    fake.report({ playing: true, timeControlStatus: 'playing' });
    expect(state().playing).toBe(false);
  });

  it('stays playing while waiting for data', async () => {
    await start();
    fake.playing = false;
    fake.report({ timeControlStatus: 'waitingToPlayAtSpecifiedRate' });
    expect(state().playing).toBe(true);
  });

  it('replaces the article being played, keeping its place, and relabels the lock screen', async () => {
    await start('a');
    playTo(90);
    await start('b', view({ positionSeconds: 5 }));
    expect(api.savePosition).toHaveBeenCalledWith('a', 90);
    expect(state()).toMatchObject({ articleId: 'b', playing: true, time: 5, last: 'b' });
    expect(fake.setActiveForLockScreen).toHaveBeenCalledTimes(1);
    expect(fake.updateLockScreenMetadata).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Title b' }));
    player.close();
    expect(fake.setActiveForLockScreen).toHaveBeenLastCalledWith(false);
  });

  it('only the last of two quick picks plays', async () => {
    const first = player.load(track('a'), view());
    const second = player.load(track('b'), view());
    await Promise.all([first, second]);
    await open();
    expect(fake.replace).toHaveBeenCalledTimes(1);
    expect(state().articleId).toBe('b');
  });

  it('pressing Listen on what is loaded carries on without a new link', async () => {
    await start();
    player.pause();
    await player.load(track('a'), view());
    expect(api.audio).toHaveBeenCalledTimes(1);
    expect(state().playing).toBe(true);
  });

  it('gives up on an article whose audio cannot be fetched', async () => {
    api.audio.mockRejectedValueOnce(new Error('x'));
    await player.load(track('a'), view());
    expect(state()).toMatchObject({ articleId: null, error: { articleId: 'a' } });
  });

  it('marks a finished article read, and plays it again from the start', async () => {
    await start();
    fake.playing = false;
    fake.currentTime = 600;
    fake.report({ didJustFinish: true });
    expect(state()).toMatchObject({ playing: false, time: 600, last: null });
    expect(setProgress).toHaveBeenCalledWith('a', 1);
    expect(api.savePosition).toHaveBeenLastCalledWith('a', 600);
    player.play();
    expect(fake.seekTo).toHaveBeenLastCalledWith(0);
    expect(state()).toMatchObject({ playing: true, last: 'a' });
  });
});

describe('expired links', () => {
  it('renews a dead link and carries on from the same place', async () => {
    await start();
    playTo(100);
    const before = fake.uri;
    await fail();
    expect(fake.uri).not.toBe(before);
    expect(state()).toMatchObject({ playing: true, time: 100 });
    await open();
    expect(fake.currentTime).toBe(100);
    expect(state()).toMatchObject({ playing: true, loading: false });
  });

  it('stops when the renewed link fails too, and a tap tries again', async () => {
    await start();
    playTo(100);
    await fail();
    const asked = api.audio.mock.calls.length;
    await fail();
    expect(api.audio).toHaveBeenCalledTimes(asked);
    expect(state().playing).toBe(false);
    expect(state().error?.message).toMatch(/stopped loading/);
    player.toggle();
    await settle();
    await open();
    expect(fake.currentTime).toBe(100);
    expect(state()).toMatchObject({ playing: true, error: null });
  });

  it('closing failed audio keeps the place', async () => {
    await start();
    playTo(100);
    await fail();
    await fail();
    api.savePosition.mockClear();
    player.close();
    expect(api.savePosition.mock.calls).toEqual([['a', 100]]);
  });

  it('pausing while a link is renewed is respected', async () => {
    await start();
    playTo(100);
    await fail();
    player.pause();
    await open();
    expect(fake.playing).toBe(false);
    expect(state().playing).toBe(false);
  });

  it('renews ahead of time without stopping, and keeps the old link if that fails', async () => {
    await start();
    playTo(100);
    now += 14 * MINUTE;
    api.audio.mockRejectedValueOnce(new Error('offline'));
    fake.pause.mockClear();
    playTo(800 / 2);
    await settle();
    expect(state()).toMatchObject({ playing: true, loading: false });
    expect(fake.replace).toHaveBeenCalledTimes(1);
    now += 30_000;
    playTo(430);
    await settle();
    expect(fake.replace).toHaveBeenCalledTimes(2);
    expect(fake.muted).toBe(true);
    await open();
    expect(fake.muted).toBe(false);
    expect(fake.currentTime).toBe(430);
    expect(fake.pause).not.toHaveBeenCalled();
    expect(state().playing).toBe(true);
  });

  it('asks for a new link when resumed after a long pause', async () => {
    await start();
    player.pause();
    now += 60 * MINUTE;
    player.play();
    await settle();
    await open();
    expect(api.audio).toHaveBeenCalledTimes(2);
    expect(state()).toMatchObject({ playing: true, time: 40 });
  });
});

describe('whose listening it is', () => {
  it('sign-out stops playback and forgets the last article', async () => {
    await start();
    expect(state().last).toBe('a');
    player.setAccount(null);
    expect(fake.playing).toBe(false);
    expect(state()).toMatchObject({ articleId: null, last: null });
    expect(api.savePosition).not.toHaveBeenCalled();
    player.setAccount('user-1');
    expect(state().last).toBeNull();
  });

  it('sign-out while the link is on its way plays nothing', async () => {
    const loading = player.load(track('a'), view());
    player.setAccount(null);
    await loading;
    expect(fake.replace).not.toHaveBeenCalled();
  });

  it('remembers the last article for the same account only', () => {
    const saved = JSON.stringify({ userId: 'user-2', articleId: 'z' });
    storage.setItem('kami.narration.last', saved);
    player.setAccount('user-2');
    expect(state().last).toBe('z');
    player.setAccount('user-3');
    expect(state().last).toBeNull();
    expect(storage.getItem('kami.narration.last')).toBeNull();
  });

  it('closing keeps the article to continue; deleting it does not', async () => {
    await start();
    player.close();
    expect(state()).toMatchObject({ articleId: null, last: 'a' });
    await start();
    api.savePosition.mockClear();
    player.forgetArticle('a');
    expect(state()).toMatchObject({ articleId: null, last: null });
    expect(api.savePosition).not.toHaveBeenCalled();
  });

  it('re-creating the audio stops the old copy without saving its place', async () => {
    await start();
    player.dropReplaced('a', view());
    expect(state().articleId).toBe('a');
    player.dropReplaced('a', view({ createdAt: 2, state: 'queued' }));
    expect(state().articleId).toBeNull();
    expect(api.savePosition).not.toHaveBeenCalled();
  });

  it('continues only audio that is still finished', async () => {
    await start();
    player.close();
    api.get.mockRejectedValueOnce(new Error('offline'));
    expect(await player.resumeArticle(track('a'))).toBe(false);
    expect(state().last).toBe('a');
    api.get.mockResolvedValueOnce(view({ positionSeconds: 70 }));
    expect(await player.resumeArticle(track('a'))).toBe(true);
    expect(state()).toMatchObject({ articleId: 'a', time: 70 });
    player.close();
    api.get.mockResolvedValueOnce(null);
    expect(await player.resumeArticle(track('a'))).toBe(false);
    expect(state().last).toBeNull();
  });
});
