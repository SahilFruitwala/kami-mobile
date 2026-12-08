/** Narration voices (Deepgram Aura-2). Mirrors web `src/lib/narration-voices.ts`; the id is the model stored on each narration. */
export const NARRATION_VOICES = [
  { id: 'aura-2-thalia-en', name: 'Thalia', accent: 'American', note: 'Clear, warm' },
  { id: 'aura-2-draco-en', name: 'Draco', accent: 'British', note: 'Warm, trustworthy' },
] as const;

export type NarrationVoiceId = (typeof NARRATION_VOICES)[number]['id'];

export const DEFAULT_NARRATION_VOICE: NarrationVoiceId = NARRATION_VOICES[0].id;

export const isNarrationVoice = (id: unknown): id is NarrationVoiceId => NARRATION_VOICES.some((v) => v.id === id);

export const voiceName = (id: NarrationVoiceId) => NARRATION_VOICES.find((v) => v.id === id)?.name ?? 'Voice';
