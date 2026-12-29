/** @jest-environment ./src/lib/testing/jsdom-env.js */
/** Image text in the reader: ported from the web's tests/image-text-switch.test.mjs, plus what only this page does. */
import { canReadImages, hasImageText, TEXT_FIRST_OPENING, UNREAD_IMAGES_NOTE } from '@/lib/image-text';
import { chooseImageView, dropImage, revealText, setUpImageText, type ImageViews } from '@/lib/image-text-switch';
import { clearHighlights, paintHighlights, prepareArticle, selectionQuote } from '@/lib/reader-html';

const src = (n: number) => `https://a.test/${n}.png`;
const block = (n: number, first = false) =>
  `${first ? TEXT_FIRST_OPENING : TEXT_FIRST_OPENING.replace(' data-image-text="first"', '')}<p>Picture ${n} words</p></blockquote>`;
const figure = (n: number) => `<figure><img src="${src(n)}"></figure>`;
const BODY = (first = false) => `<p>Before it.</p>${figure(1)}${block(1, first)}<p>After it.</p>`;

function render(html: string, { views = new Map() as ImageViews, native = true } = {}) {
  const prepared = prepareArticle(html, 'https://a.test/', 'https://kami.test', native);
  document.body.innerHTML = prepared.html;
  const root = document.body.firstElementChild!;
  setUpImageText(root, views);
  const hidden = (selector: string) => [...root.querySelectorAll(selector)].map((el) => el.hasAttribute('hidden'));
  return {
    root,
    views,
    prepared,
    tap: (label: string) => chooseImageView(root.querySelector(`button[aria-label="${label}"]`)!, views),
    images: () => hidden('img'),
    texts: () => hidden('blockquote'),
    paint: (...quotes: string[]) => {
      paintHighlights(root, quotes.map((text, i) => ({ id: `h${i}`, text, color: 'sumi' })));
      setUpImageText(root, views);
      return quotes.map((_, i) => [...root.querySelectorAll(`mark[data-hid="h${i}"]`)].map((m) => m.textContent).join('|'));
    },
  };
}

describe('the switch', () => {
  it.each([true, false])('shows the image, and swaps to the text on request (native images: %s)', (native) => {
    const view = render(BODY(), { native });
    expect([view.images(), view.texts()]).toEqual([[false], [true]]);
    expect(view.tap('Text')).toBe(true);
    expect([view.images(), view.texts()]).toEqual([[true], [false]]);
    expect([...view.views.keys()]).toEqual([src(1)]);
    view.tap('Image');
    expect([view.images(), view.texts()]).toEqual([[false], [true]]);
    expect(chooseImageView(view.root.querySelector('p')!, view.views)).toBe(false);
  });

  it('opens a mostly-text image as text, unless the reader chose otherwise', () => {
    expect(render(BODY(true)).images()).toEqual([true]);
    expect(render(BODY(true), { views: new Map([[src(1), 'image']]) }).images()).toEqual([false]);
  });

  it('adds one switch however often it runs, with no text of its own', () => {
    const { root, views } = render(BODY());
    const before = root.textContent;
    setUpImageText(root, views);
    expect(root.querySelectorAll('.image-text-switch')).toHaveLength(1);
    expect(root.textContent).toBe(before);
  });

  it('never hides an image that had no text', () => {
    const view = render(`<p><img src="${src(1)}"><img src="${src(2)}"></p>${block(1, true)}`);
    expect([view.images(), view.texts()]).toEqual([[false, false], [true]]);
    view.tap('Show text');
    expect([view.images(), view.texts()]).toEqual([[false, false], [false]]);
    view.tap('Hide text');
    expect(view.texts()).toEqual([true]);
  });

  it("leaves a post's own quotes alone", () => {
    const { root } = render(`${figure(1)}<blockquote><p>A quote</p></blockquote>`);
    expect(root.querySelector('.image-text-switch')).toBeNull();
  });

  it('shows the text when its image cannot be loaded', () => {
    const view = render(BODY());
    dropImage(view.root.querySelector('img')!);
    expect(view.texts()).toEqual([false]);
    expect(view.root.querySelector('.image-text-switch')).toBeNull();
    view.paint('After it.');
    expect(view.texts()).toEqual([false]);
  });
});

describe('the article page with image text', () => {
  it('keeps the markup, and numbers blocks whether or not they are showing', () => {
    const view = render(BODY(true));
    expect(view.root.querySelector('blockquote')!.getAttribute('data-image-text')).toBe('first');
    expect(view.root.querySelector('img')!.getAttribute('data-kami-src')).toBe(src(1));
    const spoken = ['Before it.', 'Text in image', 'Picture 1 words', 'After it.'];
    expect(view.prepared.blocks).toEqual(spoken);
    expect(render(BODY()).prepared.blocks).toEqual(spoken);
    spoken.forEach((text, i) => expect(view.root.querySelector(`[data-b="${i}"]`)!.textContent).toBe(text));
  });

  it('still reads bare text aloud when only the image text has blocks', () => {
    expect(render(`<div>Bare words<img src="${src(1)}">${block(1)}</div>`).prepared.blocks).toEqual(['Bare wordsText in imagePicture 1 words']);
    expect(render(`${figure(1)}${block(1)}`).prepared.blocks).toEqual(['Text in image', 'Picture 1 words']);
  });

  it('never hides a highlight, and goes back when it is removed', () => {
    const view = render(BODY());
    expect(view.paint('Picture 1')).toEqual(['Picture 1']);
    expect([view.images(), view.texts()]).toEqual([[true], [false]]);
    view.paint();
    expect(view.texts()).toEqual([true]);
    view.tap('Image');
    view.paint('Picture 1');
    expect(view.texts()).toEqual([true]);
  });

  it('paints a quote saved across an image before its text was read', () => {
    const view = render(BODY());
    expect(view.paint('Before it.After it.')).toEqual(['Before it.|After it.']);
    expect(view.texts()).toEqual([true]);
    clearHighlights(view.root);
    expect(view.root.querySelector('mark')).toBeNull();
  });

  it('quotes only what is showing, and finds it again', () => {
    const view = render(BODY());
    const range = document.createRange();
    range.setStart(view.root.querySelector('p')!.firstChild!, 0);
    range.setEnd(view.root.lastElementChild!.firstChild!, 5);
    const quote = selectionQuote(range);
    expect(quote).toBe('Before it.After');
    expect(view.paint(quote)).toEqual(['Before it.|After']);
    view.paint();
    view.tap('Text');
    range.setStart(view.root.querySelector('p')!.firstChild!, 0);
    range.setEnd(view.root.lastElementChild!.firstChild!, 5);
    const all = selectionQuote(range);
    expect(all).toBe('Before it.Picture 1 wordsAfter');
    expect(view.paint(all)).toEqual(['Before it.|Picture 1 words|After']);
  });

  it('brings out text being read aloud, unless the reader chose the image', () => {
    const view = render(BODY());
    const [heading, words] = [1, 2].map((n) => view.root.querySelector(`[data-b="${n}"]`)!);
    const control = view.root.querySelector('.image-text-switch');
    expect(revealText(heading, view.views)).toBe(control);
    expect(view.texts()).toEqual([false]);
    expect(revealText(words, view.views)).toBe(words);
    view.paint('After it.');
    expect(view.texts()).toEqual([false]);
    view.tap('Image');
    expect(revealText(words, view.views)).toBe(control);
    expect(view.texts()).toEqual([true]);
  });
});

describe('canReadImages', () => {
  it('is offered for images not read yet, or only partly', () => {
    expect(canReadImages('<p>No pictures</p>')).toBe(false);
    expect(canReadImages(figure(1))).toBe(true);
    expect(canReadImages(BODY(true))).toBe(false);
    expect(hasImageText(BODY(true))).toBe(true);
    expect(canReadImages(BODY() + UNREAD_IMAGES_NOTE + figure(2))).toBe(true);
  });
});
