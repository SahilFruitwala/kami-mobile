import { http, IMPORT_TIMEOUT_MS, orNull, seg } from './client';
import {
  LIBRARY_BOOT_LIMIT,
  type BulkSaveLinksResult,
  type Folder,
  type Highlight,
  type HighlightOp,
  type ImageTextResult,
  type ImportLink,
  type ImportLinksResult,
  type LibraryCursor,
  type LibraryItem,
  type LibraryPage,
  type LibrarySnapshot,
  type SaveUrlResult,
  type TagOp,
} from './types';

export type LibraryItemPatch = {
  archived?: boolean;
  favorited?: boolean;
  note?: string;
  folderId?: string | null;
  tags?: string[];
  highlights?: Highlight[];
  tagOps?: TagOp[];
  highlightOps?: HighlightOp[];
};

/** `archivedAgoMs`: how long ago it was archived, for a change made offline. An older server ignores it. */
type SentItemPatch = LibraryItemPatch & { archivedAgoMs?: number };

/** The server reads images for up to 30 seconds, plus the last image and fetching the page. */
const IMAGE_TEXT_TIMEOUT_MS = 60_000;
export type BulkSaveBody = { urls: string[]; folderId?: string; tags?: string[] };

export const libraryApi = {
  /** One keyset page, newest first. The first page (no cursor) also carries folders + total. */
  page: ({ limit = LIBRARY_BOOT_LIMIT, cursor }: { limit?: number; cursor?: LibraryCursor | null } = {}) =>
    http.get<LibraryPage>('/api/library', { limit, cursorSavedAt: cursor?.savedAt, cursorId: cursor?.id }),

  /** Full library including article bodies. */
  export: () => http.get<LibrarySnapshot>('/api/library/export'),

  /** Delete every article and folder on the account. */
  wipe: () => http.delete<void>('/api/library'),

  /**
   * Fetch, extract and store one link server-side (existing saves are returned as-is). `readImages`
   * reads the text in its images; unset, the server does so when the page has little text of its own.
   */
  saveUrl: (url: string, opts: { linkOnly?: boolean; readImages?: boolean } = {}) =>
    http.post<SaveUrlResult>('/api/library/save', { url, ...opts }, undefined, opts.linkOnly ? undefined : IMAGE_TEXT_TIMEOUT_MS),

  /** Read the text in a saved article's images. */
  readImageText: (id: string) => http.post<ImageTextResult>(`/api/library/image-text/${seg(id)}`, {}, undefined, IMAGE_TEXT_TIMEOUT_MS),

  /** Extract + save up to 50 links in one go; folder and tags go on new articles only. The server reads pages for up to 33 s. */
  bulkSave: (body: BulkSaveBody) => http.post<BulkSaveLinksResult>('/api/library/bulk', body, undefined, 60_000),

  /** Add links as stubs (up to 2000 a request). Saved URLs are skipped untouched; `dryRun` counts without writing. */
  importLinks: (links: ImportLink[], opts: { dryRun?: boolean } = {}) =>
    http.post<ImportLinksResult>('/api/library/import-links', { links, dryRun: opts.dryRun }, undefined, IMPORT_TIMEOUT_MS),

  items: {
    get: (id: string) => orNull(http.get<LibraryItem>(`/api/library/items/${seg(id)}`)),
    /** Insert or update by id / canonical URL / URL — the returned id may differ. Replaces every field of an article it matches. */
    upsert: (item: LibraryItem) =>
      // Links saved offline by earlier versions have 0 minutes, which the server refuses.
      http.post<LibraryItem>('/api/library/items?fresh=1', { ...item, readingMinutes: Math.max(1, item.readingMinutes) }),
    /** The same, for an article from an export file: not a new capture, so the server doesn't tidy it. */
    restore: (item: LibraryItem) => http.post<LibraryItem>('/api/library/items', item),
    patch: (id: string, patch: SentItemPatch) => orNull(http.patch<LibraryItem>(`/api/library/items/${seg(id)}`, patch)),
    remove: (id: string) => http.delete<void>(`/api/library/items/${seg(id)}`),
  },

  folders: {
    add: (folder: { id?: string; name: string }) => http.post<Folder>('/api/library/folders', folder),
    rename: (id: string, name: string) => http.patch<void>(`/api/library/folders/${seg(id)}`, { name }),
    remove: (id: string) => http.delete<void>(`/api/library/folders/${seg(id)}`),
  },
};
