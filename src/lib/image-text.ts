/**
 * Where text read from an image lives in an article: a marked quote placed right after the image.
 * It is part of the body, so it can be highlighted, read aloud and summarised like any other text.
 *
 * Copied from the web's `src/lib/image-text.ts` (the parts a client needs). Keep in sync.
 */

const IMAGE_TEXT_OPENING = '<blockquote><p><strong>Text in image</strong></p>';
/** The same, for an image that is mostly text: the reader shows the text first. */
export const TEXT_FIRST_OPENING = IMAGE_TEXT_OPENING.replace('<blockquote>', '<blockquote data-image-text="first">');
const OPENING = /<blockquote( data-image-text="first")?><p><strong>Text in image<\/strong><\/p>/g;

/** Stands before the first image not yet read, when one go wasn't enough for all. */
export const UNREAD_IMAGES_NOTE = '<blockquote><p><em>Images below this point have not been read yet.</em></p></blockquote>';

/**
 * Mark image text for styling. Added when shown: stored bodies carry no classes, and a post's own
 * quotes can open the same way.
 */
export function markImageText(contentHtml: string): string {
  return contentHtml.replace(OPENING, (opening) => opening.replace('<blockquote', '<blockquote class="image-text"'));
}

export function hasImageText(contentHtml: string): boolean {
  return contentHtml.search(OPENING) !== -1;
}

/** Whether there are images still waiting for their turn. */
export function canReadImages(contentHtml: string): boolean {
  if (!/<img\b/i.test(contentHtml)) return false;
  return contentHtml.includes(UNREAD_IMAGES_NOTE) || !hasImageText(contentHtml);
}
