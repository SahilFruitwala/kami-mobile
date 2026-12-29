import { NativeModule, requireOptionalNativeModule } from 'expo';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { storage } from '@/lib/storage';

/**
 * Audio made on the phone by its own voices: free, offline, and played by the same player as
 * server-made audio. The files are temporary; the few newest are kept with their listening places.
 */

type Events = { onProgress: (event: { progress: number }) => void };

declare class PhoneVoiceModule extends NativeModule<Events> {
  /** Speak the blocks into a file. Rejects with ERR_CANCELLED when cancelled, or when another render starts. */
  render(blocks: string[], voice: string | null, output: string): Promise<{ duration: number; starts: number[] }>;
  cancel(): Promise<void>;
}

/** `modules/phone-voice`. Missing on the web and in builds made before it was added. */
const native = requireOptionalNativeModule<PhoneVoiceModule>('PhoneVoice');

export const phoneAudioSupported = native !== null;

export type PhoneAudio = {
  articleId: string;
  /** When it was made; tells one copy from the next, like a narration's `createdAt`. */
  createdAt: number;
  file: string;
  durationSeconds: number;
  positionSeconds: number;
  /** Where each block of the article starts, in seconds. */
  starts: number[];
  /** The text it was made from (`textKey`). */
  textKey: string;
  voice: string | null;
};

const KEY = 'kami.phone-audio';
const KEEP = 3;

type PhoneState = {
  /** Newest first. */
  audios: PhoneAudio[];
  making: { articleId: string; progress: number } | null;
};

export const usePhoneAudio = create<PhoneState>(() => ({ audios: [], making: null }));

const set = usePhoneAudio.setState;
const get = usePhoneAudio.getState;

let account: string | null = null;
/** Bumped whenever a render starts or is dropped, so its late answers are ignored. */
let run = 0;

const dir = () => new Directory(Paths.cache, 'phone-audio');

function keep(audios: PhoneAudio[]) {
  set({ audios });
  if (account) storage.setItem(KEY, JSON.stringify({ userId: account, audios }));
}

function deleteFile(name: string) {
  try {
    const file = new File(dir(), name);
    if (file.exists) file.delete();
  } catch {
    // The system clears this folder too.
  }
}

/** Whose device this is now (null: signed out). Another account's audio is deleted. */
export function setPhoneAccount(userId: string | null) {
  if (userId === account && userId !== null) return;
  cancelPhoneAudio();
  account = userId;
  let saved: { userId?: unknown; audios?: PhoneAudio[] } | null = null;
  try {
    saved = JSON.parse(storage.getItem(KEY) ?? 'null');
  } catch {
    // Unreadable: start over.
  }
  if (userId && saved?.userId === userId && Array.isArray(saved.audios)) return set({ audios: saved.audios });
  set({ audios: [] });
  storage.removeItem(KEY);
  if (!phoneAudioSupported) return;
  try {
    if (dir().exists) dir().delete();
  } catch {
    // The system clears this folder too.
  }
}

/** Identifies a text without keeping it (FNV-1a, with the length). */
export function textKey(blocks: readonly string[]): string {
  const text = blocks.join('\n');
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return `${text.length}-${(hash >>> 0).toString(36)}`;
}

/** The block being read at a time. Blocks with nothing to say start together with the next one. */
export function blockAt(starts: readonly number[], seconds: number): number {
  let block = 0;
  // The player can land a hair before the place it was sent to.
  while (block + 1 < starts.length && starts[block + 1] <= seconds + 0.05) block++;
  return block;
}

/** The article's audio, if its file is still there. */
export function phoneAudio(articleId: string): PhoneAudio | null {
  const audio = get().audios.find((a) => a.articleId === articleId);
  if (!audio) return null;
  if (new File(dir(), audio.file).exists) return audio;
  dropPhoneAudio(articleId);
  return null;
}

/** Where the player finds the audio. */
export function phoneAudioLink(articleId: string): { url: string; expiresAt: number } {
  const audio = phoneAudio(articleId);
  if (!audio) throw new Error('The audio is no longer on this phone. Press Listen to make it again.');
  return { url: new File(dir(), audio.file).uri, expiresAt: Infinity };
}

export function savePhonePosition(articleId: string, createdAt: number, positionSeconds: number) {
  if (!get().audios.some((a) => a.articleId === articleId && a.createdAt === createdAt)) return;
  keep(get().audios.map((a) => (a.articleId === articleId ? { ...a, positionSeconds } : a)));
}

export function dropPhoneAudio(articleId: string) {
  if (get().making?.articleId === articleId) cancelPhoneAudio();
  const audio = get().audios.find((a) => a.articleId === articleId);
  if (!audio) return;
  keep(get().audios.filter((a) => a !== audio));
  deleteFile(audio.file);
}

export function cancelPhoneAudio() {
  if (!get().making) return;
  run++;
  set({ making: null });
  void native?.cancel().catch(() => undefined);
}

type Request = { articleId: string; blocks: readonly string[]; voice: string | null; /** Block to start listening from. */ from: number };

/** Make an article's audio, replacing any it had. Null when it was cancelled. */
export async function makePhoneAudio({ articleId, blocks, voice, from }: Request): Promise<PhoneAudio | null> {
  if (!native) throw new Error('This version of KAMI cannot save the phone’s voice.');
  const mine = ++run;
  const createdAt = Date.now();
  const file = `${createdAt}.${Platform.OS === 'ios' ? 'm4a' : 'wav'}`;
  set({ making: { articleId, progress: 0 } });
  const progress = native.addListener('onProgress', (e) => {
    if (mine === run) set({ making: { articleId, progress: e.progress } });
  });
  try {
    dir().create({ intermediates: true, idempotent: true });
    const { duration, starts } = await native.render([...blocks], voice, new File(dir(), file).uri);
    if (mine !== run) {
      deleteFile(file);
      return null;
    }
    const audio: PhoneAudio = { articleId, createdAt, file, durationSeconds: duration, positionSeconds: starts[from] ?? 0, starts, textKey: textKey(blocks), voice };
    const others = get().audios.filter((a) => a.articleId !== articleId);
    const gone = [...get().audios.filter((a) => a.articleId === articleId), ...others.slice(KEEP - 1)];
    keep([audio, ...others.slice(0, KEEP - 1)]);
    gone.forEach((a) => deleteFile(a.file));
    return audio;
  } catch (e) {
    if (mine !== run) return null;
    throw e;
  } finally {
    progress.remove();
    if (mine === run) set({ making: null });
  }
}
