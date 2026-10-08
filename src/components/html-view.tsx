'use dom';

import type { DOMProps } from 'expo/dom';
import { useMemo, type MouseEvent } from 'react';

import { prepareArticle } from '@/lib/reader-html';

type Colors = { text: string; muted: string; accent: string; border: string; element: string };

/**
 * Server-sanitised HTML (extract results) rendered in an isolated page: re-sanitised here, no
 * scripts, links handed to the native side. Size the native view with `dom.matchContents`.
 */
export default function HtmlView({
  html,
  baseUrl,
  colors,
  onOpenLink,
}: {
  dom?: DOMProps;
  html: string;
  baseUrl: string;
  colors: Colors;
  onOpenLink: (href: string) => Promise<void>;
}) {
  const inner = useMemo(() => ({ __html: prepareArticle(html, baseUrl, '').html }), [html, baseUrl]);
  const onClick = (e: MouseEvent) => {
    const link = (e.target as Element).closest('a[href]');
    if (!link) return;
    e.preventDefault();
    void onOpenLink(link.getAttribute('href')!);
  };
  return (
    <div onClick={onClick} style={{ color: colors.text, font: '15px/1.55 -apple-system, system-ui, sans-serif', overflowWrap: 'break-word' }}>
      <style>{`
        html, body { margin: 0; padding: 0; background: transparent; }
        .kami-html > :first-child { margin-top: 0; } .kami-html > :last-child { margin-bottom: 0; }
        .kami-html a { color: ${colors.accent}; }
        .kami-html h1, .kami-html h2, .kami-html h3 { font-size: 1.05em; margin: 1em 0 0.4em; }
        .kami-html ul, .kami-html ol { padding-left: 1.3em; }
        .kami-html table { display: block; overflow-x: auto; border-collapse: collapse; font-size: 0.9em; }
        .kami-html td, .kami-html th { border: 1px solid ${colors.border}; padding: 4px 6px; }
        .kami-html code, .kami-html pre { font-family: ui-monospace, Menlo, monospace; font-size: 0.85em; background: ${colors.element}; }
        .kami-html pre { padding: 8px; border-radius: 6px; overflow-x: auto; }
        .kami-html img { max-width: 100%; height: auto; }
      `}</style>
      <div className="kami-html" dangerouslySetInnerHTML={inner} />
    </div>
  );
}
