'use dom';

import { IS_DOM, type DOMProps } from 'expo/dom';
import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type MouseEvent } from 'react';

import { useLatest } from '@/hooks/use-latest';
import { PAIRED_HEADING, chooseImageView, dropImage, revealText, setUpImageText, showText, type ImageViews } from '@/lib/image-text-switch';
import {
  fromHighlightsKey,
  highlightNode,
  highlightsKey,
  paintHighlights,
  prepareArticle,
  prepareHero,
  selectionQuote,
  type PaintableHighlight,
} from '@/lib/reader-html';
import { activeHeadingIndex, type TocEntry } from '@/lib/reader-toc';

/** Colours and type for the page — the native side derives these from the paper tone and prefs. */
export type ReaderLook = {
  bg: string;
  text: string;
  muted: string;
  accent: string;
  border: string;
  element: string;
  font: string;
  fontSize: number;
  lineHeight: number;
  /** Side margin on phones, px. */
  margin: number;
  /** Column max-width (margins included), px. */
  maxWidth: number;
};

export type EndAction = 'archive' | 'favorite' | 'details' | 'original' | 'next';

/** Something in the text to scroll to; a new nonce repeats the jump. */
export type Jump = { kind: 'heading' | 'highlight'; id: string; nonce: number };

type Props = {
  dom?: DOMProps;
  html: string;
  articleUrl: string;
  apiOrigin: string;
  /** Load every image through `resolveImage` (on-device store, works offline). */
  nativeImages: boolean;
  title: string;
  byline: string;
  heroImage: string | null;
  highlights: PaintableHighlight[];
  /** Highlight being edited (outlined). */
  activeId: string | null;
  inks: Record<string, string>;
  look: ReaderLook;
  initialProgress: number;
  /** Height of the native panel covering the bottom of the page. */
  bottomInset: number;
  /** Bump to drop the current text selection (after it was inked or the panel was closed). */
  clearSelection: number;
  /** Picked in the contents or the highlights list. */
  jump: Jump | null;
  /** Block being read aloud. */
  speaking: number | null;
  archived: boolean;
  favorited: boolean;
  /** Title of the article to read next, and where it comes from. */
  nextTitle: string | null;
  nextLabel: string;
  onSelection: (quote: string | null) => Promise<void>;
  onHighlightPress: (id: string) => Promise<void>;
  onTap: () => Promise<void>;
  onOpenLink: (href: string) => Promise<void>;
  onProgress: (progress: number, block: number) => Promise<void>;
  onBlocks: (blocks: string[]) => Promise<void>;
  /** The contents list (empty when there are too few headings). */
  onHeadings: (entries: TocEntry[]) => Promise<void>;
  /** The section being read changed; null above the first heading. */
  onActiveHeading: (id: string | null) => Promise<void>;
  /** The highlight to scroll to isn't in the text. */
  onJumpMissed: () => Promise<void>;
  onEndAction: (action: EndAction) => Promise<void>;
  resolveImage: (src: string) => Promise<string | null>;
};

/** Images already handed over by the native side, keyed by URL (survives re-renders). */
const imageCache = new Map<string, string>();

/**
 * The article page. Rendered as a DOM component so readers get the platform's own text selection:
 * long-press a word, drag the handles, pick an ink in the native panel.
 */
export default function ReaderBody(props: Props) {
  const { html, articleUrl, apiOrigin, nativeImages, heroImage, highlights, activeId, look, inks, bottomInset, speaking } = props;
  const scroller = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const lastQuote = useRef<string | null>(null);
  const restored = useRef(false);
  const imageViews = useRef<ImageViews>(new Map());
  // Native actions change identity on every render; read them through a ref.
  const actions = useLatest(props);

  const prepared = useMemo(() => prepareArticle(html, articleUrl, apiOrigin, nativeImages), [html, articleUrl, apiOrigin, nativeImages]);
  // A stable object: React 19 rewrites innerHTML whenever this prop's identity changes.
  const inner = useMemo(() => ({ __html: prepared.html }), [prepared]);
  const heroHtml = useMemo(() => prepareHero(heroImage, html, articleUrl, apiOrigin, nativeImages), [heroImage, html, articleUrl, apiOrigin, nativeImages]);
  const hero = useMemo(() => ({ __html: heroHtml }), [heroHtml]);
  const paintKey = highlightsKey(highlights);

  useEffect(() => {
    void actions.current.onBlocks(prepared.blocks);
    void actions.current.onHeadings(prepared.headings);
  }, [prepared, actions]);

  // Paint highlights in place so images and scroll position are untouched.
  useLayoutEffect(() => {
    if (!body.current) return;
    paintHighlights(body.current, fromHighlightsKey(paintKey));
    // After painting: image text with a highlight in it opens as text.
    setUpImageText(body.current, imageViews.current);
  }, [paintKey, prepared]);

  useLayoutEffect(() => {
    body.current?.querySelectorAll('mark.active').forEach((m) => m.classList.remove('active'));
    if (activeId) body.current?.querySelectorAll(`mark[data-hid="${CSS.escape(activeId)}"]`).forEach((m) => m.classList.add('active'));
  }, [activeId, paintKey, prepared]);

  // Proxy images need the session token, and offline images live on the device: the native side loads them.
  useEffect(() => {
    let alive = true;
    // Loaded by the page itself: a broken picture at the top is better left out.
    page.current?.querySelectorAll<HTMLImageElement>('.kami-hero img[src]:not([data-kami-src])').forEach((img) => (img.onerror = () => dropImage(img)));
    page.current?.querySelectorAll<HTMLImageElement>('img[data-kami-src]').forEach((img) => {
      const src = img.dataset.kamiSrc!;
      const hit = imageCache.get(src);
      if (hit) return void (img.src = hit);
      void actions.current.resolveImage(src).then((data) => {
        if (!data && alive && img.hasAttribute('data-kami-direct')) {
          img.onerror = () => dropImage(img);
          img.src = src;
          return;
        }
        if (!data) return dropImage(img);
        imageCache.set(src, data);
        if (alive) img.src = data;
      });
    });
    return () => {
      alive = false;
    };
  }, [prepared, hero, actions]);

  // Resume where the reader left off (once, after the first layout).
  useEffect(() => {
    const el = scroller.current;
    if (!el || restored.current) return;
    restored.current = true;
    const p = props.initialProgress;
    if (p > 0 && p < 1) requestAnimationFrame(() => (el.scrollTop = p * (el.scrollHeight - el.clientHeight)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prepared]);

  // Reading progress and the first visible block (where read-aloud starts).
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const report = () => {
      timer = null;
      const max = el.scrollHeight - el.clientHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, el.scrollTop / max)) : 1;
      const box = el.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + 72)?.closest('[data-b]');
      void actions.current.onProgress(p, hit ? Number(hit.getAttribute('data-b')) : 0);
    };
    const onScroll = () => {
      timer ??= setTimeout(report, 250);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (timer) clearTimeout(timer);
    };
  }, [actions]);

  // The section being read, for the contents list.
  useEffect(() => {
    const el = scroller.current;
    const { headings } = prepared;
    if (!el || !headings.length) return;
    let last: string | null | undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const update = () => {
      timer = null;
      const top = el.getBoundingClientRect().top;
      const tops = headings.map((h) => (headingNode(body.current, h.id)?.getBoundingClientRect().top ?? Infinity) - top);
      const id = headings[activeHeadingIndex(tops)]?.id ?? null;
      if (id === last) return;
      last = id;
      void actions.current.onActiveHeading(id);
    };
    const onScroll = () => {
      timer ??= setTimeout(update, 250);
    };
    update();
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (timer) clearTimeout(timer);
    };
  }, [prepared, actions]);

  // Jump to a heading picked in the contents list, or to a highlight.
  const jumpKind = props.jump?.kind;
  const jumpId = props.jump?.id;
  const jumpNonce = props.jump?.nonce;
  useEffect(() => {
    const el = scroller.current;
    if (!el || !jumpId) return;
    const highlight = jumpKind === 'highlight';
    const node = highlight ? highlightNode(body.current, jumpId) : headingNode(body.current, jumpId);
    if (!node) {
      if (highlight) void actions.current.onJumpMissed();
      return;
    }
    if (highlight) showText(node, imageViews.current);
    // A heading goes to the top; a highlight keeps some of the text before it.
    const above = highlight ? el.clientHeight / 4 : 16;
    const top = el.scrollTop + node.getBoundingClientRect().top - el.getBoundingClientRect().top - above;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top, behavior: still ? 'auto' : 'smooth' });
  }, [jumpKind, jumpId, jumpNonce, actions]);

  // Report the selection once the handles settle.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const report = () => {
      const sel = document.getSelection();
      let quote: string | null = null;
      if (sel && !sel.isCollapsed && sel.rangeCount) {
        const range = sel.getRangeAt(0);
        if (body.current?.contains(range.commonAncestorContainer)) quote = selectionQuote(range);
      }
      if (quote !== null && quote.length < 2) quote = null;
      if (quote === lastQuote.current) return;
      lastQuote.current = quote;
      void actions.current.onSelection(quote);
    };
    const onChange = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(report, 200);
    };
    document.addEventListener('selectionchange', onChange);
    return () => {
      document.removeEventListener('selectionchange', onChange);
      if (timer) clearTimeout(timer);
    };
  }, [actions]);

  useEffect(() => {
    if (!props.clearSelection) return;
    lastQuote.current = null;
    document.getSelection()?.removeAllRanges();
  }, [props.clearSelection]);

  // Keep the selection / highlight being edited above the native panel.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !bottomInset) return;
    const sel = document.getSelection();
    const target =
      (activeId && body.current?.querySelector(`mark[data-hid="${CSS.escape(activeId)}"]`)?.getBoundingClientRect()) ||
      (sel && !sel.isCollapsed && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null);
    if (!target) return;
    const bottom = target.bottom - el.getBoundingClientRect().top;
    const visibleBottom = el.clientHeight - bottomInset - 16;
    if (bottom > visibleBottom) el.scrollBy({ top: bottom - visibleBottom, behavior: 'smooth' });
  }, [bottomInset, activeId]);

  // Read-aloud: mark the current block and keep it in view.
  useEffect(() => {
    body.current?.querySelectorAll('.speaking').forEach((n) => n.classList.remove('speaking'));
    if (speaking == null) return;
    const node = body.current?.querySelector(`[data-b="${speaking}"]`);
    if (!node) return;
    node.classList.add('speaking');
    const el = scroller.current;
    if (!el) return;
    const shown = revealText(node, imageViews.current);
    const r = shown.getBoundingClientRect();
    const top = el.getBoundingClientRect().top;
    if (r.top - top < 48 || r.bottom - top > el.clientHeight - 48) shown.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [speaking, prepared]);

  const onClick = (e: MouseEvent) => {
    const target = e.target as Element;
    if (chooseImageView(target, imageViews.current)) return;
    const link = target.closest('a[href]');
    if (link) {
      e.preventDefault();
      void actions.current.onOpenLink(link.getAttribute('href')!);
      return;
    }
    // A tap that only collapsed a selection shouldn't also open things.
    const sel = document.getSelection();
    if (sel && !sel.isCollapsed) return;
    const mark = target.closest('mark[data-hid]');
    if (mark) void actions.current.onHighlightPress(mark.getAttribute('data-hid')!);
    else void actions.current.onTap();
  };

  const vars = {
    '--bg': look.bg,
    '--text': look.text,
    '--muted': look.muted,
    '--accent': look.accent,
    '--border': look.border,
    '--element': look.element,
    '--font': look.font,
    '--size': `${look.fontSize}px`,
    '--lh': String(look.lineHeight),
    '--margin': `${look.margin}px`,
    '--column': `${look.maxWidth}px`,
    ...Object.fromEntries(Object.entries(inks).map(([k, v]) => [`--ink-${k}`, v])),
  } as CSSProperties;

  // An article can be all pictures, with no text until they are read.
  const hasContent = prepared.blocks.length > 0 || prepared.html.includes('<img');

  return (
    <div ref={scroller} className="kami-scroller" style={vars} onClick={onClick}>
      <style>{css(IS_DOM)}</style>
      <article ref={page} className="kami-page" style={{ paddingBottom: bottomInset + 64 }}>
        <p className="kami-byline">
          <a href={articleUrl}>{props.byline}</a>
        </p>
        <h1 className="kami-title">{props.title}</h1>
        {heroHtml ? <figure className="kami-hero" dangerouslySetInnerHTML={hero} /> : null}
        {hasContent ? (
          <div ref={body} className="kami-body" dangerouslySetInnerHTML={inner} />
        ) : (
          <p className="kami-muted">There is no readable text in this article.</p>
        )}
        <footer className="kami-end">
          <span className="kami-rule" />
          {props.nextTitle ? (
            <button
              type="button"
              className="kami-next"
              onClick={(e) => {
                e.stopPropagation();
                void actions.current.onEndAction('next');
              }}>
              <span className="kami-next-label">{props.nextLabel}</span>
              <span>{props.nextTitle}</span>
            </button>
          ) : null}
          <div className="kami-end-actions">
            <EndButton label={props.archived ? 'Move to inbox' : 'Archive'} onPress={() => actions.current.onEndAction('archive')} />
            <EndButton label={props.favorited ? 'Unfavorite' : 'Favorite'} onPress={() => actions.current.onEndAction('favorite')} />
            <EndButton label="Tags & notes" onPress={() => actions.current.onEndAction('details')} />
            <EndButton label="Open original" onPress={() => actions.current.onEndAction('original')} />
          </div>
        </footer>
      </article>
    </div>
  );
}

const headingNode = (root: Element | null, id: string) => root?.querySelector(`[data-toc="${id}"]`) ?? null;

function EndButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <button
      type="button"
      className="kami-end-button"
      onClick={(e) => {
        e.stopPropagation();
        onPress();
      }}>
      {label}
    </button>
  );
}

const css = (standalone: boolean) => `
${standalone ? 'html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; -webkit-text-size-adjust: 100%; }' : ''}
.kami-scroller {
  position: absolute; inset: 0; overflow-y: auto; overflow-x: hidden;
  background: var(--bg); color: var(--text);
  -webkit-overflow-scrolling: touch; overscroll-behavior: contain;
  -webkit-tap-highlight-color: transparent;
}
.kami-page { max-width: var(--column); margin: 0 auto; padding: 8px var(--margin) 0; box-sizing: border-box; }
@media (min-width: 700px) { .kami-page { padding-left: 24px; padding-right: 24px; } }
.kami-byline { margin: 8px 0 4px; font: 13px/1.4 -apple-system, system-ui, sans-serif; color: var(--muted); }
.kami-byline a { color: inherit; text-decoration: none; }
.kami-title {
  margin: 0 0 24px; font-family: var(--font); font-weight: 700;
  font-size: calc(var(--size) + 12px); line-height: 1.2; letter-spacing: -0.01em;
}
.kami-hero { margin: 0 0 24px; }
.kami-hero:empty { display: none; }
.kami-hero img { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 8px; background: var(--element); -webkit-touch-callout: none; }
.kami-muted { color: var(--muted); font-family: var(--font); font-size: var(--size); }
.kami-body {
  font-family: var(--font); font-size: var(--size); line-height: var(--lh);
  overflow-wrap: break-word; word-break: break-word; hyphens: auto;
  -webkit-user-select: text; user-select: text;
}
.kami-body p, .kami-body ul, .kami-body ol, .kami-body figure, .kami-body pre, .kami-body blockquote, .kami-body table { margin: 0 0 1em; }
.kami-body h1, .kami-body h2, .kami-body h3, .kami-body h4, .kami-body h5, .kami-body h6 { line-height: 1.3; margin: 1.4em 0 0.5em; }
.kami-body h1 { font-size: 1.4em; } .kami-body h2 { font-size: 1.25em; } .kami-body h3 { font-size: 1.1em; } .kami-body h4, .kami-body h5, .kami-body h6 { font-size: 1em; }
.kami-body ul, .kami-body ol { padding-left: 1.4em; }
.kami-body li { margin: 0.3em 0; }
.kami-body blockquote { margin-left: 0; padding-left: 1em; border-left: 3px solid var(--border); font-style: italic; }
/* Text read from an image is a transcript, not a quotation. */
.kami-body blockquote.image-text { font-style: normal; }
.kami-body ${PAIRED_HEADING} { display: none; }
.kami-body .image-text-switch {
  display: flex; justify-content: flex-end; gap: 2px; margin: 1em 0 0.35em;
  font: 12px/1 -apple-system, system-ui, sans-serif;
  -webkit-user-select: none; user-select: none;
}
/* The label is drawn, not written, so it never joins a selection or a highlight. */
.kami-body .image-text-switch button {
  appearance: none; background: none; color: inherit; font: inherit; opacity: 0.6;
  border: 1px solid transparent; border-radius: 999px; padding: 0 16px; min-width: 44px; min-height: 44px;
}
.kami-body .image-text-switch button::after { content: attr(data-label); }
.kami-body .image-text-switch button[aria-pressed="true"] { border-color: color-mix(in srgb, currentColor 30%, transparent); opacity: 1; }
.kami-body a { color: var(--accent); text-decoration-thickness: 1px; text-underline-offset: 2px; -webkit-touch-callout: none; }
.kami-body img { display: block; max-width: 100%; height: auto; margin: 1.2em auto; border-radius: 8px; -webkit-touch-callout: none; }
.kami-body img:not([src]) { min-height: 120px; width: 100%; background: var(--element); }
.kami-body [hidden] { display: none !important; }
.kami-body figcaption { font-size: 0.8em; color: var(--muted); text-align: center; }
.kami-body pre, .kami-body code { font-family: ui-monospace, Menlo, monospace; font-size: 0.85em; }
.kami-body pre { background: var(--element); padding: 12px; border-radius: 8px; overflow-x: auto; white-space: pre; }
.kami-body table { display: block; overflow-x: auto; border-collapse: collapse; font-size: 0.9em; }
.kami-body td, .kami-body th { border: 1px solid var(--border); padding: 4px 8px; }
.kami-body hr { border: 0; height: 1px; background: var(--border); margin: 2em 0; }
.kami-body mark { color: inherit; border-radius: 3px; padding: 0.05em 0; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
.kami-body mark[data-color="vermilion"] { background: var(--ink-vermilion); }
.kami-body mark[data-color="bamboo"] { background: var(--ink-bamboo); }
.kami-body mark[data-color="sumi"] { background: var(--ink-sumi); }
.kami-body mark.active { text-decoration: underline; text-decoration-color: var(--accent); text-decoration-thickness: 2px; text-underline-offset: 3px; }
.kami-body .speaking { background: color-mix(in srgb, var(--accent) 12%, transparent); border-radius: 4px; box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 12%, transparent); }
.kami-end { margin-top: 40px; display: flex; flex-direction: column; align-items: center; gap: 20px; }
.kami-rule { width: 48px; height: 1px; background: var(--border); }
.kami-next {
  appearance: none; border: 0; background: var(--element); color: var(--text); width: 100%; box-sizing: border-box;
  display: flex; flex-direction: column; gap: 4px; text-align: left; overflow-wrap: anywhere;
  font: 600 16px/1.35 -apple-system, system-ui, sans-serif; padding: 14px 16px; border-radius: 12px; min-height: 44px;
}
.kami-next:active { opacity: 0.6; }
.kami-next-label { font-weight: 400; font-size: 13px; color: var(--muted); }
.kami-end-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
.kami-end-button {
  appearance: none; border: 1px solid var(--border); background: var(--element); color: var(--text);
  font: 600 14px/1 -apple-system, system-ui, sans-serif; padding: 12px 16px; border-radius: 12px; min-height: 44px;
}
.kami-end-button:active { opacity: 0.6; }
`;
