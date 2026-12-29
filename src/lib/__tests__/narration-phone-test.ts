import * as expo from 'expo';

import { narrationApi } from '@/lib/api/narration';
import { blockAt, cancelPhoneAudio, makePhoneAudio, phoneAudio, textKey, usePhoneAudio } from '@/lib/narration/phone';
import * as player from '@/lib/narration/player';

const mockFiles = new Set<string>();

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
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'cache' },
  Directory: class {
    exists = true;
    create() {}
    delete() {
      mockFiles.clear();
    }
  },
  File: class {
    uri: string;
    constructor(_dir: unknown, name: string) {
      this.uri = `file:///${name}`;
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    delete() {
      mockFiles.delete(this.uri);
    }
  },
}));
jest.mock('expo', () => {
  const native = { render: jest.fn(), cancel: jest.fn(async () => undefined), addListener: jest.fn(() => ({ remove: () => undefined })) };
  return { requireOptionalNativeModule: () => native, native };
});
jest.mock('expo-audio', () => {
  let listener: (s: object) => void = () => undefined;
  const fake = {
    playing: false,
    muted: false,
    isLoaded: false,
    currentTime: 0,
    duration: 0,
    uri: '',
    addListener: (_: string, fn: typeof listener) => (listener = fn),
    play: () => {
      fake.playing = true;
      fake.report();
    },
    pause: () => {
      fake.playing = false;
      fake.report();
    },
    replace: (source: { uri: string }) => Object.assign(fake, { uri: source.uri, isLoaded: false, currentTime: 0 }),
    seekTo: async (s: number) => void (fake.currentTime = s),
    setPlaybackRate: () => undefined,
    setActiveForLockScreen: () => undefined,
    updateLockScreenMetadata: () => undefined,
    report: () => listener({ ...fake, isBuffering: false, timeControlStatus: fake.playing ? 'playing' : 'paused', didJustFinish: false, error: null }),
  };
  return { createAudioPlayer: () => fake, setAudioModeAsync: async () => undefined, fake };
});

const { native } = expo as unknown as { native: { render: jest.Mock; cancel: jest.Mock } };
const { fake } = jest.requireMock<{ fake: { uri: string; isLoaded: boolean; currentTime: number; report: () => void } }>('expo-audio');
const state = () => player.useNarrationStore.getState();
const track = (id: string) => ({ articleId: id, title: id, byline: '', siteName: '', heroImage: null });
const make = async (articleId: string, from = 0) => (await makePhoneAudio({ articleId, blocks: ['One.', '—', 'Two.'], voice: null, from }))!;
const play = async (id: string, from = 0) => {
  await player.load(track(id), await make(id, from), 'phone');
  fake.isLoaded = true;
  fake.report();
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

let clock = 1000;
beforeEach(() => {
  jest.spyOn(Date, 'now').mockImplementation(() => ++clock);
  jest.clearAllMocks();
  native.render.mockImplementation(async (_blocks: string[], _voice: string | null, output: string) => {
    mockFiles.add(output);
    return { duration: 60, starts: [0, 20, 20] };
  });
  player.setAccount(null);
  player.setAccount('user-1');
});

test('plays from the block on screen, with nothing asked of the server', async () => {
  await play('a', 2);
  expect(state()).toMatchObject({ articleId: 'a', source: 'phone', playing: true, time: 20 });
  expect(fake.uri).toBe(`file:///${phoneAudio('a')!.file}`);
  fake.currentTime = 33.4;
  fake.report();
  player.pause();
  expect(phoneAudio('a')!.positionSeconds).toBe(33);
  expect(narrationApi.audio).not.toHaveBeenCalled();
  expect(narrationApi.savePosition).not.toHaveBeenCalled();
});

test('continue listening picks up the phone’s audio, until its file is gone', async () => {
  await play('a');
  player.close();
  expect(await player.resumeArticle(track('a'))).toBe(true);
  expect(state()).toMatchObject({ articleId: 'a', source: 'phone' });
  player.close();
  mockFiles.clear();
  expect(await player.resumeArticle(track('a'))).toBe(false);
  expect(state().last).toBeNull();
  expect(narrationApi.get).not.toHaveBeenCalled();
});

test('changes to the server’s audio leave the phone’s playing; deleting the article does not', async () => {
  await play('a');
  player.dropReplaced('a', { createdAt: 5, state: 'queued' });
  player.forgetAudio('a');
  expect(state()).toMatchObject({ articleId: 'a', playing: true, last: 'a' });
  player.forgetArticle('a');
  expect(state()).toMatchObject({ articleId: null, last: null });
  expect(mockFiles.size).toBe(0);
});

test('keeps the three newest files, one for each article', async () => {
  for (const id of ['a', 'b', 'c', 'd', 'd']) await make(id);
  expect(usePhoneAudio.getState().audios.map((a) => a.articleId)).toEqual(['d', 'c', 'b']);
  expect(mockFiles.size).toBe(3);
});

test('a cancelled render leaves nothing behind', async () => {
  let finish = () => undefined as void;
  native.render.mockImplementationOnce((_b, _v, output: string) => new Promise((resolve) => (finish = () => (mockFiles.add(output), resolve({ duration: 1, starts: [0] })))));
  const making = make('a');
  expect(usePhoneAudio.getState().making).toEqual({ articleId: 'a', progress: 0 });
  cancelPhoneAudio();
  finish();
  expect(await making).toBeNull();
  expect(native.cancel).toHaveBeenCalled();
  expect(usePhoneAudio.getState()).toEqual({ audios: [], making: null });
  expect(mockFiles.size).toBe(0);
});

test('signing out deletes the audio', async () => {
  await make('a');
  player.setAccount(null);
  expect(mockFiles.size).toBe(0);
  player.setAccount('user-1');
  expect(phoneAudio('a')).toBeNull();
});

test('finds the block being read, and tells texts apart', () => {
  expect([0, 19.9, 19.96, 40].map((s) => blockAt([0, 20, 20, 35], s))).toEqual([0, 0, 2, 3]);
  expect(textKey(['a', 'b'])).not.toBe(textKey(['a', 'c']));
});
