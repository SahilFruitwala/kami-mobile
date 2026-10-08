import type { Db } from './types';

const day = 86_400_000;
const now = Date.now();

export const seed: Db = {
  feeds: [
    { id: 'f1', title: 'The Daily Page', url: 'https://example.com/feed.xml' },
    { id: 'f2', title: 'Slow Tech Weekly', url: 'https://example.org/rss' },
  ],
  entries: [
    {
      id: 'e1',
      feedId: 'f1',
      title: 'What we learned from a year of reading offline',
      url: 'https://example.com/offline-year',
      summary: 'A retrospective on reading without a connection and what changed.',
      publishedAt: now - 3_600_000 * 5,
      read: false,
      saved: false,
    },
    {
      id: 'e2',
      feedId: 'f1',
      title: 'Typefaces for long reads',
      url: 'https://example.com/typefaces',
      summary: 'Serif or sans? A short tour of what holds up past the first page.',
      publishedAt: now - day,
      read: false,
      saved: false,
    },
    {
      id: 'e3',
      feedId: 'f2',
      title: 'Notes on calm software',
      url: 'https://example.org/calm',
      summary: 'Software that does less, deliberately.',
      publishedAt: now - 2 * day,
      read: true,
      saved: false,
    },
  ],
  shelves: [
    {
      id: 's1',
      kind: 'book',
      title: 'The Overstory',
      creator: 'Richard Powers',
      year: 2018,
      status: 'active',
      progress: 140,
      total: 502,
      genres: ['Literary fiction', 'Nature'],
      overview:
        'Nine strangers, each summoned by a different tree, are drawn together to defend the last of the old-growth forests. A novel about activism, resistance and the slow lives of trees.',
      link: 'https://openlibrary.org/search?q=The+Overstory',
      notes: 'Read the "Roots" section slowly.',
      createdAt: now - 40 * day,
    },
    {
      id: 's2',
      kind: 'series',
      title: 'Severance',
      year: 2022,
      status: 'active',
      progress: 6,
      total: 19,
      seasons: [
        { number: 1, episodes: 9 },
        { number: 2, episodes: 10 },
      ],
      watched: ['1:1', '1:2', '1:3', '1:4', '1:5', '1:6'],
      genres: ['Drama', 'Mystery', 'Sci-Fi'],
      overview:
        'Mark leads a team of office workers whose memories have been surgically divided between their work and personal lives. When a mysterious colleague appears outside of work, it begins a journey to discover the truth about their jobs.',
      link: 'https://www.themoviedb.org/tv/95396',
      createdAt: now - 20 * day,
    },
    {
      id: 's3',
      kind: 'movie',
      title: 'Perfect Days',
      year: 2023,
      creator: 'Wim Wenders',
      status: 'done',
      rating: 5,
      genres: ['Drama'],
      overview:
        'Hirayama cleans public toilets in Tokyo and seems content with his simple, structured life. A series of unexpected encounters gradually reveals more of his past.',
      link: 'https://www.themoviedb.org/movie/976893',
      notes: 'The morning routine scenes. Rewatch on a slow Sunday.',
      createdAt: now - 60 * day,
      completedAt: now - 30 * day,
    },
    {
      id: 's5',
      kind: 'movie',
      title: 'Past Lives',
      year: 2023,
      creator: 'Celine Song',
      status: 'planned',
      genres: ['Drama', 'Romance'],
      overview:
        'Nora and Hae Sung, two deeply connected childhood friends, are separated after Nora’s family emigrates from South Korea. Twenty years later they are reunited for one fateful week.',
      link: 'https://www.themoviedb.org/movie/666277',
      createdAt: now - 5 * day,
    },
    { id: 's4', kind: 'wishlist', title: 'Braiding Sweetgrass', creator: 'Robin Wall Kimmerer', status: 'planned', createdAt: now - 10 * day },
  ],
};
