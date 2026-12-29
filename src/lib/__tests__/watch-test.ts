import { filterByService, watchCountries, watchServices, type Providers } from '../watch';
import type { ShelfCard } from '../api/types';

const card = (id: string, tmdbId: number | null) => ({ id, tmdbId }) as unknown as ShelfCard;
const providers: Providers = {
  '1': [{ code: 'US', name: 'United States', streaming: [{ name: 'Netflix' }, { name: 'Max' }], rent: [] }],
  '2': [
    { code: 'US', name: 'United States', streaming: [{ name: 'Netflix' }], rent: [] },
    { code: 'GB', name: 'United Kingdom', streaming: [{ name: 'Max' }], rent: [] },
  ],
};

describe('watch filter', () => {
  it('keeps titles streaming on the service in that country', () => {
    const items = [card('a', 1), card('b', 2), card('c', null)];
    expect(filterByService(items, providers, 'US', 'Max').map((i) => i.id)).toEqual(['a']);
    expect(filterByService(items, providers, 'GB', 'Max').map((i) => i.id)).toEqual(['b']);
  });
  it('ranks services by how many titles carry them', () => {
    expect(watchServices(providers, 'US', null)).toEqual([['Netflix', 2], ['Max', 1]]);
    expect(watchServices(providers, 'US', 'Hulu')).toContainEqual(['Hulu', 0]);
  });
  it('lists countries including the chosen one', () => {
    expect(watchCountries(providers, 'DE').map((c) => c.code).sort()).toEqual(['DE', 'GB', 'US']);
  });
});
