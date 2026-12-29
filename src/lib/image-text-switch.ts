/**
 * In the reader, show an image or the text read from it, not both. The body holds both (see
 * image-text.ts); this hides one side and adds the switch. Runs inside the reader's DOM component
 * and edits the page in place: nothing is re-rendered, so scroll, marks and loaded images stay.
 *
 * Same rules as the web's `src/lib/image-text-switch.ts`; keep in sync. Only here, because this page
 * paints highlights in place, loads images itself and reads aloud: refreshing a switch already set
 * up, `dropImage`, `showText` and `revealText`.
 */

type View = 'image' | 'text';

/** What the reader picked, by the first image's address. Outlives a re-render. */
export type ImageViews = Map<string, View>;

type Group = {
  key: string;
  images: Element[];
  blocks: Element[];
  paired: boolean;
  control: Element;
  /** Read-aloud reached this text. */
  revealed: boolean;
  /** None of its images could be loaded: only the text is left. */
  lost: boolean;
};

const SWITCH = 'image-text-switch';
/** The group of a switch, an image or a block of image text. */
const groups = new WeakMap<Element, Group>();

export const IMAGE_TEXT = 'blockquote.image-text';
/** Beside its image's switch the "Text in image" heading says nothing new, so CSS hides it. */
export const PAIRED_HEADING = `${IMAGE_TEXT}[data-paired] > p:first-child`;

const isBlock = (el: Element | null) => !!el?.matches(IMAGE_TEXT);
// Images the native side loads have no `src` yet, or a data URL.
const addressOf = (img: Element) => img.getAttribute('data-kami-src') ?? img.getAttribute('src') ?? '';

function show({ images, blocks, paired, control }: Group, view: View) {
  for (const block of blocks) block.toggleAttribute('hidden', view === 'image');
  // With an image that had no text in the group, hiding them would lose it.
  for (const img of images) img.toggleAttribute('hidden', paired && view === 'text');
  for (const button of control.querySelectorAll('button')) {
    const own = button.getAttribute('data-view') as View;
    button.setAttribute('aria-pressed', String(own === view));
    if (!paired) {
      // One button: show the text under the images, or put it away.
      button.setAttribute('data-view', view === 'text' ? 'image' : 'text');
      const label = view === 'text' ? 'Hide text' : 'Show text';
      button.setAttribute('data-label', label);
      button.setAttribute('aria-label', label);
      button.setAttribute('aria-pressed', 'false');
    }
  }
}

/** The view a group opens with: the reader's pick, else text when it is mostly text or must not be hidden. */
function showDefault(group: Group, views: ImageViews) {
  const { key, blocks, paired, revealed } = group;
  const textFirst = paired && blocks.every((b) => b.getAttribute('data-image-text') === 'first');
  // A highlight must not be hidden.
  const highlighted = blocks.some((b) => b.querySelector('mark'));
  show(group, views.get(key) ?? (textFirst || highlighted || revealed ? 'text' : 'image'));
}

function makeSwitch(document: Document, paired: boolean): Element {
  const control = document.createElement('div');
  control.setAttribute('class', SWITCH);
  control.setAttribute('role', 'group');
  control.setAttribute('aria-label', 'Image or its text');
  const options: [View, string][] = paired
    ? [
        ['image', 'Image'],
        ['text', 'Text'],
      ]
    : [['text', 'Show text']];
  for (const [view, label] of options) {
    const button = document.createElement('button');
    button.setAttribute('type', 'button');
    button.setAttribute('data-view', view);
    button.setAttribute('data-label', label);
    button.setAttribute('aria-label', label);
    control.appendChild(button);
  }
  return control;
}

/** Add a switch to each image with text. Run it again after highlights are painted: switches already there take their view again. */
export function setUpImageText(root: Element, views: ImageViews): void {
  for (const first of root.querySelectorAll(IMAGE_TEXT)) {
    const known = groups.get(first);
    if (known) {
      if (!known.lost && known.blocks[0] === first) showDefault(known, views);
      continue;
    }
    const anchor = first.previousElementSibling;
    // Only the first of a run of blocks.
    if (!anchor || isBlock(anchor)) continue;
    const images = anchor.matches('img') ? [anchor] : Array.from(anchor.querySelectorAll('img'));
    if (!images.length) continue;
    const blocks = [first];
    for (let next = first.nextElementSibling; next && isBlock(next); next = next.nextElementSibling) blocks.push(next);
    const paired = blocks.length >= images.length;
    if (paired) for (const block of blocks) block.setAttribute('data-paired', '');

    const control = makeSwitch(root.ownerDocument, paired);
    const group: Group = { key: addressOf(images[0]), images, blocks, paired, control, revealed: false, lost: false };
    for (const el of [control, ...images, ...blocks]) groups.set(el, group);
    anchor.parentNode!.insertBefore(control, anchor);
    showDefault(group, views);
  }
}

/** Handle a tap on a switch. False when the tap was on something else. */
export function chooseImageView(target: Element, views: ImageViews): boolean {
  const control = target.closest(`.${SWITCH}`);
  const group = control && groups.get(control);
  if (!group) return false;
  const view = target.closest('button')?.getAttribute('data-view') as View | undefined;
  if (view) {
    views.set(group.key, view);
    show(group, view);
  }
  return true;
}

/** Take an image that can't be loaded off the page. When it was the last of its group, its text is shown instead. */
export function dropImage(img: Element): void {
  const group = groups.get(img);
  img.remove();
  if (!group || group.images.some((i) => i.isConnected)) return;
  group.lost = true;
  group.control.remove();
  for (const block of group.blocks) {
    block.removeAttribute('hidden');
    block.removeAttribute('data-paired');
  }
}

/** The reader asked for something in this text (a highlight in it): show it, even if they had chosen the image. */
export function showText(node: Element, views: ImageViews): void {
  const block = node.closest(IMAGE_TEXT);
  const group = block && groups.get(block);
  if (!group || group.lost) return;
  views.set(group.key, 'text');
  show(group, 'text');
}

/**
 * Read-aloud reached this block: bring its text out if it is behind an image, unless the reader chose
 * that image. Returns what to keep in view: the block, or the switch when the block isn't showing.
 */
export function revealText(node: Element, views: ImageViews): Element {
  const block = node.closest(IMAGE_TEXT);
  const group = block && groups.get(block);
  if (!block || !group || group.lost) return node;
  if (block.hasAttribute('hidden') && !views.has(group.key)) {
    group.revealed = true;
    show(group, 'text');
  }
  return block.hasAttribute('hidden') || node.matches(PAIRED_HEADING) ? group.control : node;
}
