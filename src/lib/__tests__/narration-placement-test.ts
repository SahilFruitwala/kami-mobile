import { miniPlayerPlace } from '@/lib/narration/placement';

const at = (route: string, over: Partial<Parameters<typeof miniPlayerPlace>[0]> = {}) =>
  miniPlayerPlace({ segments: route.split('/').filter(Boolean), openId: undefined, playingId: 'a', focusedId: null, ...over });

describe('mini player placement', () => {
  it('sits above the tab bar, or at the bottom of pushed screens', () => {
    expect(at('(tabs)')).toBe('tabs');
    expect(at('(tabs)/settings')).toBe('tabs');
    expect(at('shelves/[kind]/[id]', { openId: 'a' })).toBe('pushed');
    expect(at('settings/reader')).toBe('pushed');
  });

  it('shows in another article’s reader, but not in its own or with focus controls away', () => {
    expect(at('article/[id]', { openId: 'b' })).toBe('pushed');
    expect(at('article/[id]', { openId: 'a' })).toBeNull();
    expect(at('article/[id]', { openId: 'b', focusedId: 'b' })).toBeNull();
  });

  it('stays out of modals, sign-in, and when nothing is loaded', () => {
    for (const route of ['add', 'save', 'share', 'shelves/add', 'collections/add', 'settings/delete-library', 'sign-in', 'onboarding', '']) expect(at(route)).toBeNull();
    expect(at('(tabs)', { playingId: null })).toBeNull();
  });
});
