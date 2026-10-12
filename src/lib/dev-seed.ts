import { randomUUID } from 'expo-crypto';

import type { LibraryItem } from '@/lib/api/types';
import { countItems, upsertItems } from '@/lib/db/items';

const day = 86_400_000;

const sample = (over: Partial<LibraryItem> & Pick<LibraryItem, 'title' | 'contentHtml' | 'url'>): LibraryItem => {
  const words = over.contentHtml.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;
  return {
    id: randomUUID(),
    canonicalUrl: over.url,
    author: '',
    siteName: new URL(over.url).hostname,
    source: 'blog',
    wordCount: words,
    readingMinutes: Math.max(1, Math.round(words / 220)),
    excerpt: '',
    heroImage: null,
    published: null,
    savedAt: Date.now(),
    archived: false,
    tags: [],
    folderId: null,
    highlights: [],
    favorited: false,
    note: '',
    ...over,
  };
};

/**
 * Fill an empty local db with a few sample articles so the app is usable before sign-in exists.
 * These are never queued for upload, and the first server sync replaces them.
 */
export async function seedDevData() {
  if (!__DEV__ || (await countItems()) > 0) return;
  await upsertItems([
    sample({
      url: 'https://example.com/slow-reading',
      title: 'The Case for Slow Reading',
      author: 'Mira Okafor',
      favorited: true,
      tags: ['reading', 'focus'],
      savedAt: Date.now() - day,
      contentHtml:
        '<p>We read faster than ever and remember less than we used to. The feed rewards the skim; the page rewards attention.</p><h2>Why speed is the wrong goal</h2><p>Researchers who study comprehension keep finding the same thing: the bottleneck is rarely how quickly your eyes move. It is whether you stop to connect an idea to something you already know.</p><p>A calm reading surface helps. Generous margins, a typeface you do not notice, and nothing blinking at the edge of the screen all lower the cost of staying with a paragraph a little longer.</p><blockquote><p>None of this is complicated. It is only unfashionable.</p></blockquote><h2>Practical habits</h2><ul><li>Save things to read later, then actually schedule the later.</li><li>Highlight sparingly, so that your highlights mean something.</li><li>Write one sentence in your own words at the end.</li></ul>',
      highlights: [{ id: randomUUID(), text: 'A calm reading surface helps.', note: 'Core design principle for KAMI.', createdAt: Date.now() - day, color: 'vermilion' }],
    }),
    sample({
      url: 'https://example.org/offline-first',
      title: 'Offline-First Is a Product Decision',
      author: 'Jonas Weber',
      tags: ['engineering'],
      savedAt: Date.now() - 2 * day,
      contentHtml:
        '<p>Most apps treat the network as the default and offline as an error state. Flip that, and a surprising number of design questions answer themselves.</p><h2>Queue the writes</h2><p>When a user archives an article on a train, the interface should simply show it archived. The sync happens later, and the user never needs to know a request was ever in flight.</p><h2>Cache what matters</h2><p>You cannot cache everything. Pick the thing people come for. In a reading app that is the article body, so store it where large text belongs: a local database, not a key-value blob.</p>',
    }),
    sample({
      url: 'https://example.net/paper-tones',
      title: 'Why Paper Tones Feel Better Than White',
      archived: true,
      tags: ['design'],
      savedAt: Date.now() - 9 * day,
      contentHtml:
        '<p>Pure white backgrounds are bright, and brightness is tiring over a long session. Warmer neutrals reduce glare without hurting contrast.</p><p>Sepia and soft cream have long histories in print. On screens they are a cheap, effective way to make long-form text feel less like a dashboard.</p>',
    }),
    // A spread of tags and lengths so the Gloss bookshelf has something to group.
    ...SHELF_SAMPLES.map(([title, author, tag, minutes], i) =>
      sample({
        url: `https://example.com/shelf-${i + 1}`,
        title,
        author,
        tags: [tag],
        savedAt: Date.now() - (i + 3) * day,
        archived: i % 7 === 6,
        excerpt: `${title}: a sample article for trying the library offline.`,
        contentHtml: `<p>${'A placeholder paragraph for a sample article. '.repeat(minutes * 6)}</p>`,
      }),
    ),
  ]);
}

const SHELF_SAMPLES: [title: string, author: string, tag: string, minutes: number][] = [
  ['How Transistors Learned to Think', 'Ada Moreno', 'technology', 14],
  ['The Quiet Revolution in Battery Chemistry', 'Lin Park', 'science', 9],
  ['Notes on Building Small Software', 'Sam Okafor', 'technology', 6],
  ['Why the Tides Keep Time', 'Marta Ruiz', 'science', 11],
  ['A Short History of the Index Card', 'Jon Ibarra', 'history', 7],
  ['The Bread Your Grandmother Made', 'Noor Haddad', 'food', 5],
  ['What Good Type Does Quietly', 'Elise Brandt', 'design', 8],
  ['Walking the Kumano Kodo', 'Kenji Arai', 'travel', 16],
  ['Index Funds and the Long Game', 'Priya Nair', 'finance', 10],
  ['The Museum of Lost Sounds', 'Ola Berg', 'culture', 12],
  ['Teaching Kids to Ask Better Questions', 'Rosa Lind', 'education', 7],
  ['On Rest as a Skill', 'Tomás Vidal', 'health', 6],
];
