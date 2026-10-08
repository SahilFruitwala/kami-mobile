import * as WebBrowser from 'expo-web-browser';
import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Minimal, safe Markdown for agent replies (web `ChatText`): paragraphs, "- " / "1. " lists,
 * **bold** and links. Only http(s) links are tappable.
 */
export function ChatText({ text }: { text: string }) {
  const theme = useTheme();
  const base = { color: theme.text, fontSize: 16, lineHeight: 23 };
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];

  const flushPara = () => {
    if (para.length) blocks.push(<Text key={blocks.length} style={base}>{inline(para.join('\n'), theme.accent)}</Text>);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const { ordered, items } = list;
    blocks.push(
      <View key={blocks.length} style={styles.list}>
        {items.map((item, i) => (
          <View key={i} style={styles.li}>
            <Text style={[base, styles.marker, { color: theme.textSecondary }]}>{ordered ? `${i + 1}.` : '•'}</Text>
            <Text style={[base, styles.flex]}>{inline(item, theme.accent)}</Text>
          </View>
        ))}
      </View>,
    );
    list = null;
  };

  for (const raw of text.replace(/\r\n/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*•]\s+(.*)$/.exec(line);
    const numbered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    if (bullet || numbered) {
      flushPara();
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flushList();
      list ??= { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
    } else if (!line.trim()) {
      flushPara();
      flushList();
    } else {
      flushList();
      para.push(line.replace(/^#{1,6}\s+/, ''));
    }
  }
  flushPara();
  flushList();

  return <View style={styles.blocks}>{blocks}</View>;
}

const TOKEN = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s)<>]+)|\*\*([^*]+)\*\*/g;

function inline(text: string, linkColor: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const href = m[2] ?? m[3];
    if (href) {
      out.push(
        <Text key={out.length} accessibilityRole="link" style={[styles.link, { color: linkColor }]} onPress={() => void WebBrowser.openBrowserAsync(href)}>
          {m[1] ?? hostOf(href)}
        </Text>,
      );
    } else if (m[4]) {
      out.push(
        <Text key={out.length} style={styles.bold}>
          {m[4]}
        </Text>,
      );
    }
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function hostOf(href: string): string {
  try {
    const url = new URL(href);
    return url.hostname.replace(/^www\./, '') + (url.pathname.length > 1 ? url.pathname : '');
  } catch {
    return href;
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  blocks: { gap: Spacing.two },
  list: { gap: Spacing.one },
  li: { flexDirection: 'row', gap: Spacing.two },
  marker: { minWidth: 18 },
  link: { textDecorationLine: 'underline' },
  bold: { fontWeight: '700' },
});
