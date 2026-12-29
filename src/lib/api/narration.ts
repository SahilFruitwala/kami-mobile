import type { NarrationVoiceId } from '@/lib/narration/voices';

import { http, seg } from './client';

/** Mirrors web `src/lib/narration-engine.ts` / `allowance.ts` / `api/narration.ts`. */
export type NarrationState = 'queued' | 'tidying' | 'narrating' | 'joining' | 'ready' | 'paused';

/** States in which the server is still making the audio (poll while in one). */
export const ACTIVE_NARRATION: readonly NarrationState[] = ['queued', 'tidying', 'narrating', 'joining'];

/** Why Create audio didn't start. Nothing was spent. */
export type Refusal =
  | { code: 'stub' }
  | { code: 'unsupported_language' }
  | { code: 'too_long'; chars: number; limit: number }
  | { code: 'no_allowance'; needed: number; available: number };

/** The caller's narration allowance (never the Deepgram balance). */
export type AllowanceEntry = { id: string; kind: 'grant' | 'reserve' | 'release'; chars: number; note: string | null; createdAt: number };

export type AllowanceView = {
  /** Narration is set up on this server. */
  enabled: boolean;
  /** Characters available to start new narrations. */
  available: number;
  /** Characters set aside by unfinished narrations. */
  reserved: number;
  /** Recent movements, newest first. */
  entries?: AllowanceEntry[];
};

/** An article's narration as its owner sees it. */
export type NarrationView = {
  state: NarrationState;
  /** Why it stopped, when paused ("Deepgram is out of funds."). */
  pausedReason: string | null;
  partsDone: number;
  partsTotal: number;
  /** Characters reserved for it. */
  scriptChars: number;
  /** The article's text changed since this audio was made. */
  stale: boolean;
  voice: NarrationVoiceId;
  durationSeconds: number | null;
  /** Where the owner stopped listening. */
  positionSeconds: number;
  createdAt: number;
};

export type StartNarrationResult = { ok: true; narration: NarrationView } | { ok: false; refusal: Refusal };

export const narrationApi = {
  allowance: () => http.get<AllowanceView>('/api/allowance'),
  /** The article's narration, or null when it has none. */
  get: (id: string) => http.get<NarrationView | null>(`/api/narrations/${seg(id)}`),
  /** Create, resume or re-create (when stale or in another voice) the article's narration. */
  start: (id: string, voice?: NarrationVoiceId) => http.post<StartNarrationResult>(`/api/narrations/${seg(id)}`, { voice }),
  remove: (id: string) => http.delete<void>(`/api/narrations/${seg(id)}`),
  /** A short-lived URL that plays the finished audio. */
  audio: (id: string) => http.get<{ url: string; expiresAt: number }>(`/api/narrations/${seg(id)}/audio`),
  savePosition: (id: string, seconds: number) => http.put<void>(`/api/narrations/${seg(id)}/position`, { seconds }),
};
