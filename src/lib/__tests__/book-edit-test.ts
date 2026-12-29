import { bookChanges, isCoverAddress, largeCover, withRecord } from '@/components/shelves/book-record';
import { shelvesApi } from '@/lib/api/shelves';

const mockFetch = jest.fn();
jest.mock('expo/fetch', () => ({ fetch: (...args: unknown[]) => mockFetch(...args) }));

const reply = (status: number, body?: unknown) => ({ status, ok: status < 400, headers: { get: () => null }, json: async () => body });

const book = {
  title: 'Dune',
  author: 'Frank Herbert',
  publishYear: 1965,
  pageCount: null,
  overview: null,
  imageUrl: 'https://example.com/old.jpg',
};
const form = { author: 'Frank Herbert', year: '1965', pages: '', overview: '', cover: book.imageUrl };
const record = {
  title: 'Dune',
  imageUrl: 'https://covers.openlibrary.org/b/id/42-M.jpg',
  metadata: { author: 'F. Herbert', year: '1984', pages: '612', overview: 'Spice.' },
};

describe('book edit: what is sent', () => {
  beforeEach(() => mockFetch.mockReset());

  it('sends only a pasted cover, trimmed', async () => {
    mockFetch.mockResolvedValue(reply(200, { id: 'b/1', type: 'book' }));
    await shelvesApi.books.update('b/1', bookChanges(book, { ...book, imageUrl: ' https://example.com/new.jpg ' }));
    const [url, init] = mockFetch.mock.calls[0];
    expect(`${init.method} ${new URL(url).pathname} ${init.body}`).toBe(
      'PATCH /api/shelves/book/b%2F1 {"imageUrl":"https://example.com/new.jpg"}',
    );
  });

  it('sends a picked record as the large cover plus the fields it filled', () => {
    const picked = withRecord(form, record);
    expect(picked).toEqual({ ...form, pages: '612', overview: 'Spice.', cover: 'https://covers.openlibrary.org/b/id/42-L.jpg' });
    const after = { ...book, author: picked.author, pageCount: Number(picked.pages), overview: picked.overview, imageUrl: picked.cover };
    expect(bookChanges(book, after)).toEqual({
      pageCount: 612,
      overview: 'Spice.',
      imageUrl: 'https://covers.openlibrary.org/b/id/42-L.jpg',
    });
  });

  it('keeps the cover when the record has none', () => {
    expect(withRecord(form, { title: 'Dune', metadata: {} })).toEqual(form);
  });

  it('clears with null', () => {
    expect(bookChanges(book, { ...book, imageUrl: '' })).toEqual({ imageUrl: null });
    expect(JSON.stringify(bookChanges(book, { ...book, imageUrl: '  ' }))).toBe('{"imageUrl":null}');
  });

  it('sends nothing when unchanged', () => {
    expect(bookChanges(book, { ...book })).toEqual({});
    expect(bookChanges({ ...book, imageUrl: null }, { ...book, imageUrl: '' })).toEqual({});
  });

  it("passes on the server's words when it refuses the address", async () => {
    mockFetch.mockResolvedValue(reply(400, { error: 'Cover must be an http(s) image address' }));
    await expect(shelvesApi.books.update('b1', { imageUrl: 'https://' })).rejects.toThrow('Cover must be an http(s) image address');
  });
});

it('takes web addresses and blank as a cover', () => {
  for (const ok of ['', '  ', 'https://a.b/c.jpg', ' HTTP://a.b/c ']) expect(isCoverAddress(ok)).toBe(true);
  for (const bad of ['a.b/c.jpg', 'https://', 'https://a.b/c d.jpg', 'data:image/png;base64,AA', 'ftp://a.b/c']) expect(isCoverAddress(bad)).toBe(false);
});

it('asks Open Library for the large cover, and leaves other addresses alone', () => {
  expect(largeCover('https://covers.openlibrary.org/b/id/7-S.jpg')).toBe('https://covers.openlibrary.org/b/id/7-L.jpg');
  expect(largeCover('https://example.com/b/id/7-M.jpg')).toBe('https://example.com/b/id/7-M.jpg');
});
