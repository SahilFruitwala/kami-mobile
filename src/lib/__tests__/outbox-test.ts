import { mergePatches } from '@/lib/db/outbox';
import { backoff } from '@/lib/sync/outbox-runner';

describe('mergePatches', () => {
  it('lets later scalar writes win', () => {
    expect(mergePatches({ archived: true, note: 'a' }, { archived: false })).toEqual({ archived: false, note: 'a' });
  });
  it('appends op lists so they merge on the server', () => {
    const merged = mergePatches({ tagOps: [{ op: 'add', tag: 'a' }] }, { tagOps: [{ op: 'remove', tag: 'b' }], favorited: true });
    expect(merged).toEqual({ tagOps: [{ op: 'add', tag: 'a' }, { op: 'remove', tag: 'b' }], favorited: true });
  });
  it('does not invent empty op lists', () => {
    expect(mergePatches({ note: 'x' }, { note: 'y' })).toEqual({ note: 'y' });
  });
});

describe('backoff', () => {
  it('doubles from 2s and caps at 5 minutes', () => {
    expect(backoff(1)).toBe(2_000);
    expect(backoff(2)).toBe(4_000);
    expect(backoff(4)).toBe(16_000);
    expect(backoff(20)).toBe(5 * 60_000);
  });
});
