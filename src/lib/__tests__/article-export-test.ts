/** Exporting an article: what must be uploaded first, what is shared, and that nothing stays behind. */
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { ApiError } from '@/lib/api/client';
import { kindleApi } from '@/lib/api/kindle';
import { describeExportError, loadPrintImages, notOnServer, shareEpub, sharePdf } from '@/lib/article-export';
import { clearAllData } from '@/lib/db';
import { enqueue, nextPending, recordFailure } from '@/lib/db/outbox';
import { readerImage } from '@/lib/reader-images';

const mockFiles = new Map<string, unknown>();
jest.mock('expo-sqlite', () => jest.requireActual('@/lib/testing/fake-sqlite'));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'export-1' }));
jest.mock('expo-print', () => ({ printToFileAsync: jest.fn() }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn() }));
jest.mock('@/lib/api/kindle', () => ({ kindleApi: { epub: jest.fn() } }));
jest.mock('@/lib/reader-images', () => ({ readerImage: jest.fn() }));
jest.mock('expo-file-system', () => {
  class Entry {
    uri: string;
    constructor(...parts: (string | Entry)[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : p.uri)).join('/');
    }
    get exists() {
      return [...mockFiles.keys()].some((k) => k === this.uri || k.startsWith(`${this.uri}/`));
    }
    delete() {
      for (const k of [...mockFiles.keys()]) if (k === this.uri || k.startsWith(`${this.uri}/`)) mockFiles.delete(k);
    }
    create() {}
    write(content: unknown) {
      mockFiles.set(this.uri, content);
    }
    async copy(to: Entry) {
      mockFiles.set(to.uri, mockFiles.get(this.uri));
    }
  }
  return { File: Entry, Directory: Entry, Paths: { cache: 'cache:' } };
});

const share = jest.mocked(Sharing.shareAsync);
const print = jest.mocked(Print.printToFileAsync);
const image = jest.mocked(readerImage);
const article = { id: 'a', title: 'One: two', author: '', siteName: '', url: 'https://e.test/a', canonicalUrl: '', readingMinutes: 1, contentHtml: '<p>Hi</p><img src="/i.png">' };

let shared: { uri: string; content: unknown }[];
beforeEach(async () => {
  jest.clearAllMocks();
  mockFiles.clear();
  shared = [];
  share.mockImplementation(async (uri) => void shared.push({ uri, content: mockFiles.get(uri) }));
  print.mockImplementation(async () => {
    mockFiles.set('cache:/Print/x.pdf', 'PDF');
    return { uri: 'cache:/Print/x.pdf', numberOfPages: 1 };
  });
  await clearAllData();
});

it('knows when a save has not reached the server, and when it could not', async () => {
  expect(await notOnServer('a')).toBeNull();
  await enqueue({ kind: 'item.patch', itemId: 'a', patch: { archived: true } });
  expect(await notOnServer('a')).toBeNull();
  await enqueue({ kind: 'item.upsert', itemId: 'b' });
  expect(await notOnServer('b')).toMatch(/waiting to upload/);
  const first = await nextPending();
  await recordFailure(first!.seq, 'no', 1);
  await recordFailure((await nextPending())!.seq, 'no', 1);
  expect(await notOnServer('b')).toMatch(/Sync issues/);
});

it('shares the EPUB under its title, then deletes it', async () => {
  const bytes = new Uint8Array([1, 2]);
  jest.mocked(kindleApi.epub).mockResolvedValue(bytes);
  await shareEpub(article);
  expect(shared).toEqual([{ uri: 'cache:/article-exports/export-1/One two.epub', content: bytes }]);
  expect(share.mock.calls[0][1]).toMatchObject({ mimeType: 'application/epub+zip' });
  expect(mockFiles.size).toBe(0);
});

it('prints the PDF with its images embedded and leaves no file, even when sharing fails', async () => {
  image.mockResolvedValue('data:image/png;base64,AA');
  await sharePdf(article);
  expect(image).toHaveBeenCalledWith('https://e.test/i.png');
  expect(print.mock.calls[0][0]?.html).toContain('<p>Hi</p><img src="data:image/png;base64,AA" alt="">');
  expect(shared).toEqual([{ uri: 'cache:/article-exports/export-1/One two.pdf', content: 'PDF' }]);
  expect(mockFiles.size).toBe(0);

  share.mockRejectedValueOnce(new Error('nope'));
  await expect(sharePdf(article)).rejects.toThrow('nope');
  expect(mockFiles.size).toBe(0);
  await expect(sharePdf({ ...article, contentHtml: ' ' })).rejects.toThrow('no saved text');
});

it('keeps images within the limits, first ones first', async () => {
  image.mockImplementation(async (url) => (url === 'u1' ? null : 'x'.repeat(4_000_000)));
  const images = await loadPrintImages(['u0', 'u1', 'u2', 'u3', 'u4', 'u5']);
  expect([...images.keys()]).toEqual(['u0', 'u2', 'u3']);
  image.mockResolvedValue('x');
  expect((await loadPrintImages(Array.from({ length: 60 }, (_, i) => `v${i}`))).size).toBe(40);
});

it('explains a missing article and otherwise uses the server’s words', () => {
  expect(describeExportError(new ApiError(404, 'Not found'))).toMatch(/does not have this article/);
  expect(describeExportError(new ApiError(502, "Couldn't send it right now. Try again, or download the EPUB."))).toBe("Couldn't send it right now. Try again, or download the EPUB.");
});
