import { minutesLabel, topicIcon } from '@/lib/gloss/format';
import { bookSpineLook, compareTopics, hueOf, topicFamily, topicLabel, topicOf } from '@/lib/gloss/palette';

const item = (over: Partial<{ id: string; tags: string[]; readingMinutes: number; archived: boolean; highlights: unknown[] }> = {}) => ({
  id: 'a1',
  tags: [],
  readingMinutes: 8,
  archived: false,
  highlights: [],
  ...over,
});

describe('topics', () => {
  it('shelves an article by its first tag, else unsorted', () => {
    expect(topicOf(item({ tags: ['  Science ', 'health'] }))).toBe('science');
    expect(topicOf(item({ tags: [' '] }))).toBe('unsorted');
  });
  it('labels known categories, keeps written spelling, capitalises acronyms', () => {
    expect(topicLabel('technology')).toBe('Technology');
    expect(topicLabel('ios', ['iOS'])).toBe('iOS');
    expect(topicLabel('ai tools')).toBe('AI Tools');
  });
  it('orders categories first, free tags A–Z, unsorted last', () => {
    expect(['unsorted', 'zebra', 'science', 'apple', 'technology'].sort(compareTopics)).toEqual(['technology', 'science', 'apple', 'zebra', 'unsorted']);
  });
  it('gives a free-form tag a stable borrowed family', () => {
    expect(topicFamily('knitting')).toEqual(topicFamily('knitting'));
    expect(topicIcon('knitting')).toBe('pricetag-outline');
  });
});

describe('spines', () => {
  it('looks the same every time for the same id', () => {
    expect(bookSpineLook(item(), 'science')).toEqual(bookSpineLook(item(), 'science'));
  });
  it('gets wider with reading time and ribbons started pieces', () => {
    const short = bookSpineLook(item({ readingMinutes: 1 }), 'science');
    const long = bookSpineLook(item({ readingMinutes: 120 }), 'science');
    expect(long.width).toBeGreaterThan(short.width);
    expect(bookSpineLook(item({ highlights: [{}] }), 'science').ribbon).toBe(true);
    expect(bookSpineLook(item({ highlights: [{}], archived: true }), 'science').ribbon).toBe(false);
  });
  it('reads hue from hex', () => {
    expect(hueOf('#FF0000')).toBe(0);
    expect(Math.round(hueOf('#00FF00'))).toBe(120);
  });
});

describe('minutesLabel', () => {
  it('formats minutes and hours', () => {
    expect(minutesLabel(0)).toBe('1 min');
    expect(minutesLabel(60)).toBe('1 h');
    expect(minutesLabel(95)).toBe('1 h 35 min');
  });
});
