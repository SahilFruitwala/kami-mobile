import { clock, progressLabel, refusalCopy, resumeAt, words } from '@/lib/narration/format';
import { DEFAULT_NARRATION_VOICE, isNarrationVoice, voiceName } from '@/lib/narration/voices';

describe('narration format', () => {
  it('formats clock times', () => {
    expect(clock(0)).toBe('0:00');
    expect(clock(83.9)).toBe('1:23');
    expect(clock(3700)).toBe('1:01:40');
    expect(clock(-1)).toBe('0:00');
    expect(clock(NaN)).toBe('0:00');
  });

  it('describes progress', () => {
    expect(progressLabel({ state: 'tidying', partsDone: 0, partsTotal: 4 })).toBe('Cleaning up…');
    expect(progressLabel({ state: 'joining', partsDone: 4, partsTotal: 4 })).toBe('Finishing…');
    expect(progressLabel({ state: 'queued', partsDone: 0, partsTotal: 4 })).toBe('Narrating…');
    expect(progressLabel({ state: 'narrating', partsDone: 2, partsTotal: 4 })).toBe('Narrating part 3 of 4…');
    expect(progressLabel({ state: 'narrating', partsDone: 9, partsTotal: 4 })).toBe('Narrating part 4 of 4…');
  });

  it('explains every refusal', () => {
    expect(refusalCopy({ code: 'stub' }).title).toMatch(/No text/);
    expect(refusalCopy({ code: 'unsupported_language' }).body).toMatch(/English/);
    expect(refusalCopy({ code: 'too_long', chars: 600_000, limit: 300_000 }).body).toContain('100,000');
    expect(refusalCopy({ code: 'no_allowance', needed: 5000, available: 0 }).body).toMatch(/don't have narration allowance/);
    expect(refusalCopy({ code: 'no_allowance', needed: 5000, available: 1200 }).body).toContain('1,200');
    expect(words(24_000)).toBe(4000);
  });

  it('restarts a finished piece instead of resuming in its last seconds', () => {
    expect(resumeAt(0, 600)).toBe(0);
    expect(resumeAt(120, 600)).toBe(120);
    expect(resumeAt(597, 600)).toBe(0);
    expect(resumeAt(597, null)).toBe(597);
  });

  it('knows the voices', () => {
    expect(isNarrationVoice(DEFAULT_NARRATION_VOICE)).toBe(true);
    expect(isNarrationVoice('nope')).toBe(false);
    expect(voiceName('aura-2-draco-en')).toBe('Draco');
  });
});
