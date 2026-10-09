import { imageUrls } from '@/lib/reader-images';

// Hoisted above the import by babel-jest.
jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('expo-file-system', () => ({ Directory: jest.fn(), File: jest.fn(), Paths: {} }));

describe('imageUrls', () => {
  it('finds src and data-src, resolves relative paths and skips data URLs', () => {
    const html = `
      <p><img src="/img/a.png" alt=""></p>
      <img data-src='https://cdn.example.com/b.jpg?x=1&amp;y=2'>
      <img src="data:image/png;base64,AAAA">
      <img src="https://cdn.example.com/b.jpg?x=1&amp;y=2">`;
    expect(imageUrls(html, 'https://blog.example.com/post/1')).toEqual([
      'https://blog.example.com/img/a.png',
      'https://cdn.example.com/b.jpg?x=1&y=2',
    ]);
  });
  it('ignores non-http schemes', () => {
    expect(imageUrls('<img src="javascript:alert(1)">', 'https://a.com/')).toEqual([]);
  });
});
