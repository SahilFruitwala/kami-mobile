/** @jest-environment ./src/lib/testing/jsdom-env.js */
import { cutQuote } from '@/lib/library-item';
import { paintHighlights } from '@/lib/reader-html';

it.each([
  ['words', 'Some (odd) words, 100% real. '.repeat(60)],
  ['no spaces', `漢字${'😀'.repeat(600)}`],
])('a quote cut to the limit is still found in the article: %s', (_, text) => {
  const root = document.createElement('div');
  root.innerHTML = `<p>Before</p><p>${text.slice(0, 500)}<b>${text.slice(500)}</b></p>`;
  const quote = cutQuote(text.replace(/\s+/g, ' ').trim());
  expect(quote.length).toBeGreaterThan(700);
  expect(quote.length).toBeLessThanOrEqual(800);
  paintHighlights(root, [{ id: 'h', text: quote, color: 'sumi' }]);
  expect([...root.querySelectorAll('mark')].map((m) => m.textContent).join('')).toBe(quote);
});
