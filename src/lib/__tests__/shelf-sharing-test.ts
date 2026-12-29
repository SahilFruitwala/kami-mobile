import type { ActivityAction, SharedShelfList } from '@/lib/shelf-sharing';
import {
  activityText,
  activityTime,
  codeFromInput,
  formatJoinCode,
  inviteUrl,
  joinedOn,
  sharedImageUrl,
  sharedWithText,
  shelfIdFrom,
  switcherFor,
} from '@/lib/shelf-sharing';
import type { ShelfTab } from '@/lib/api/types';
import { withWatched } from '@/lib/shelves';

// The first five groups mirror web `tests/shelf-sharing.test.mjs`.
describe('join codes', () => {
  const code = 'ABCD2345EFGH6789';
  it('are read from a code or an invite link', () => {
    for (const typed of [code, 'abcd-2345-efgh-6789', ' ABCD 2345 EFGH 6789 ', inviteUrl('https://kami.test', code), `kami.test/shelves/join#${code}`])
      expect(codeFromInput(typed)).toBe(code);
  });
  it('forgive letters that look like digits', () => {
    expect(codeFromInput('OIL0-0000-0000-0000')).toBe('0110000000000000');
  });
  it('refuse anything else', () => {
    for (const bad of ['', 'ABCD', `${code}Z`, 'ABCD2345EFGH678U', 'https://kami.test/shelves', null, 7]) expect(codeFromInput(bad)).toBeNull();
  });
  it('travel after the #, which browsers never send to a server', () => {
    expect(inviteUrl('https://kami.test', code)).toBe(`https://kami.test/shelves/join#${code}`);
    expect(formatJoinCode(code)).toBe('ABCD-2345-EFGH-6789');
  });
});

describe('who a shelf is shared with', () => {
  const you = { name: 'Ann', isYou: true };
  const others = ['Bea', 'Cal', 'Dee', 'Eve'].map((name) => ({ name, isYou: false }));
  it('reads from your side', () => {
    expect(sharedWithText([you])).toBe('Only you so far');
    expect(sharedWithText([others[0], you])).toBe('You and Bea');
    expect(sharedWithText([you, ...others.slice(0, 2)])).toBe('You, Bea and Cal');
    expect(sharedWithText([you, ...others])).toBe('You, Bea and 3 others');
    expect(sharedWithText([you, { name: 'A member', isYou: false }])).toBe('You and a member');
  });
});

describe('activity wording', () => {
  const say = (type: ShelfTab, action: string, detail: string | null = null) =>
    activityText(type, { action: action as ActivityAction, detail, itemTitle: 'Dune' });
  it('fits the kind of shelf', () => {
    expect(say('movie', 'completed')).toBe('marked “Dune” watched');
    expect(say('book', 'completed')).toBe('marked “Dune” read');
    expect(say('restaurant', 'completed')).toBe('went to “Dune”');
    expect(say('wishlist', 'completed')).toBe('got “Dune”');
    expect(say('book', 'progress', 'page 120')).toBe('reached page 120 of “Dune”');
    expect(say('tv', 'watched', 'S1E2')).toBe('watched S1E2 of “Dune”');
    expect(say('tv', 'unwatched')).toBe('cleared some of “Dune”');
    expect(say('tv', 'reverted')).toBe('moved “Dune” back to “To watch”');
    expect(say('book', 'abandoned')).toBe('marked “Dune” paused');
    expect(say('movie', 'member_removed', 'Bea')).toBe('removed Bea');
  });
  it('still says something about an action from a newer server', () => {
    expect(say('movie', 'rated')).toBe('changed “Dune”');
  });
});

describe('times in the activity list', () => {
  const at = (iso: string) => activityTime(iso, Date.parse('2026-03-10T12:00:00Z'));
  it('go from minutes to days', () => {
    expect(at('2026-03-10T11:59:40Z')).toBe('just now');
    expect(at('2026-03-10T12:00:30Z')).toBe('just now');
    expect(at('2026-03-10T11:59:00Z')).toBe('1 minute ago');
    expect(at('2026-03-10T11:55:00Z')).toBe('5 minutes ago');
    expect(at('2026-03-10T09:00:00Z')).toBe('3 hours ago');
    expect(at('2026-03-09T09:00:00Z')).toBe('yesterday');
    expect(at('2026-03-07T09:00:00Z')).toBe('3 days ago');
    expect(at('2026-02-01T09:00:00Z')).toMatch(/2026/);
  });
});

describe('when someone joined', () => {
  it('tells two people apart who joined within the same minute', () => {
    const [a, b] = ['2026-03-10T09:15:04Z', '2026-03-10T09:15:31Z'];
    expect(joinedOn(a)).toMatch(/^joined .*2026$/);
    expect(joinedOn(a)).toBe(joinedOn(b));
    expect(joinedOn(a, true)).not.toBe(joinedOn(b, true));
  });
});

describe('the shelf switcher', () => {
  const shelf = (id: string, type: ShelfTab) => ({ id, type, name: id, role: 'editor' as const, ownerName: 'Bea', memberCount: 2 });
  const list = (canCreate: boolean, ...shelves: SharedShelfList['shelves']): SharedShelfList => ({ canCreate, shelves });

  it('shows nothing before the answer, on an older server, or with nothing to share', () => {
    for (const none of [undefined, null, list(false)]) expect(switcherFor(none, 'movie', undefined).show).toBe(false);
  });
  it('shows for someone who may make a shelf', () => {
    expect(switcherFor(list(true), 'movie', undefined)).toEqual({ show: true, canCreate: true, shelves: [] });
  });
  it('shows someone invited the shelves of this type only, without offering a new one', () => {
    const invited = list(false, shelf('films', 'movie'), shelf('novels', 'book'));
    expect(switcherFor(invited, 'movie', undefined)).toEqual({ show: true, canCreate: false, shelves: [invited.shelves[0]] });
    expect(switcherFor(invited, 'tv', undefined).show).toBe(false);
  });
  it('stays while a shared shelf is open, so there is a way back', () => {
    expect(switcherFor(undefined, 'movie', 'films').show).toBe(true);
  });
  it('takes only something that looks like an id from the route', () => {
    expect(shelfIdFrom('abc')).toBe('abc');
    for (const bad of ['', 7, ['a'], undefined, 'x'.repeat(201)]) expect(shelfIdFrom(bad)).toBeUndefined();
  });
});

describe('covers on a shared shelf', () => {
  it('never load straight from the address someone typed', () => {
    expect(sharedImageUrl('https://spy.test/a.png?x=1&y=2', 'https://kami.test')).toBe('https://kami.test/api/img?u=https%3A%2F%2Fspy.test%2Fa.png%3Fx%3D1%26y%3D2');
    expect(sharedImageUrl('/api/img?u=x', 'https://kami.test')).toBe('https://kami.test/api/img?u=x');
    expect(sharedImageUrl(null, 'https://kami.test')).toBeNull();
  });
});

describe('ticking an episode', () => {
  it('sets it rather than flipping it, so doing it twice changes nothing', () => {
    const row = (number: number, watched: boolean) => ({ season: 1, number, title: '', airDate: null, watched });
    const once = withWatched([row(1, false), row(2, false)], 2, true);
    expect(once?.map((e) => e.watched)).toEqual([false, true]);
    expect(withWatched(once, 2, true)).toEqual(once);
    expect(withWatched(undefined, 2, true)).toBeUndefined();
  });
});
