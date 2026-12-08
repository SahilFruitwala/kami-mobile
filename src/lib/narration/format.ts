import type { NarrationView, Refusal } from '@/lib/api/narration';

/** Playback speeds offered in the player. */
export const SPEEDS = [0.8, 1, 1.25, 1.5, 2] as const;

/** 83 → "1:23"; 3700 → "1:01:40". */
export function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

export function progressLabel(view: Pick<NarrationView, 'state' | 'partsDone' | 'partsTotal'>): string {
  if (view.state === 'tidying') return 'Cleaning up…';
  if (view.state === 'joining') return 'Finishing…';
  if (view.state === 'queued' || view.partsDone === 0) return 'Narrating…';
  return `Narrating part ${Math.min(view.partsDone + 1, view.partsTotal)} of ${view.partsTotal}…`;
}

/** Characters → a rounded word count ("about 4,000 words"). */
export const words = (chars: number) => Math.round(chars / 6 / 100) * 100;

export function refusalCopy(refusal: Refusal): { title: string; body: string } {
  switch (refusal.code) {
    case 'unsupported_language':
      return { title: 'Not available for this language yet', body: 'Audio is only available for articles in English for now.' };
    case 'too_long':
      return {
        title: 'Too long to narrate',
        body: `This piece is about ${words(refusal.chars).toLocaleString()} words; audio is limited to about ${words(refusal.limit).toLocaleString()}.`,
      };
    case 'no_allowance':
      return {
        title: 'Not enough narration allowance',
        body:
          refusal.available > 0
            ? `This article needs ${refusal.needed.toLocaleString()} characters and you have ${refusal.available.toLocaleString()} left.`
            : "You don't have narration allowance yet. Ask whoever runs this KAMI to add some.",
      };
    case 'stub':
      return { title: 'No text to narrate yet', body: 'This was saved as a link. Open it so KAMI can fetch a clean copy, then try again.' };
  }
}

/** Where to resume: not in the last few seconds of a finished piece. */
export function resumeAt(position: number, duration: number | null): number {
  if (position <= 0) return 0;
  return duration && position > duration - 5 ? 0 : position;
}
