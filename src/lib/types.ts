import type { HighlightColor } from '@/constants/theme';

export type ArticleStatus = 'inbox' | 'archive';

export type Article = {
  id: string;
  url: string;
  title: string;
  site: string;
  author?: string;
  /** Paragraph blocks. A block starting with "# " is a heading. */
  blocks: string[];
  status: ArticleStatus;
  favorite: boolean;
  tags: string[];
  folder?: string;
  note?: string;
  /** 0..1 */
  progress: number;
  savedAt: number;
  /** Link saved while offline/unextracted. */
  pending?: boolean;
};

export type Highlight = {
  id: string;
  articleId: string;
  block: number;
  text: string;
  color: HighlightColor;
  note?: string;
  createdAt: number;
};

export type FeedEntry = {
  id: string;
  feedId: string;
  title: string;
  url: string;
  summary: string;
  publishedAt: number;
  read: boolean;
  saved: boolean;
};

export type Feed = { id: string; title: string; url: string };

export type ShelfKind = 'movie' | 'series' | 'book' | 'wishlist';
export type ShelfStatus = 'planned' | 'active' | 'done';

export type ShelfItem = {
  id: string;
  kind: ShelfKind;
  title: string;
  year?: number;
  creator?: string;
  status: ShelfStatus;
  /** series: episodes watched; book: pages read */
  progress?: number;
  /** series: total episodes; book: total pages */
  total?: number;
  rating?: number;
};

export type Db = {
  articles: Article[];
  highlights: Highlight[];
  feeds: Feed[];
  entries: FeedEntry[];
  shelves: ShelfItem[];
};
