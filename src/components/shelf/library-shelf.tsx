import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useMemo, useState, type ReactElement } from 'react';

import { familyFor, hash } from '@/constants/shelf';
import { useSavedProgress } from '@/hooks/use-library';
import type { ItemSummary } from '@/lib/db/items';
import { setArchived, setFavorited } from '@/lib/library-actions';
import { PageActions, PageBody, PageChips, PageCta, PageFooter, PageProgress, PageSummary, PageTitle } from './page';
import { ShelfWall, type ShelfGroup } from './shelf-row';
import { TakeDown, type PageApi, type Pulled } from './take-down';
import type { Volume } from './volume';

const shelvedOn = (ts: number) => new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

function toVolume(a: ItemSummary, tag: string | null): Volume {
  const year = new Date(a.published ?? a.savedAt).getFullYear();
  return {
    id: a.id,
    medium: 'book',
    title: a.title || a.siteName || 'Untitled',
    byline: a.author || a.siteName || null,
    meta: [tag, Number.isFinite(year) ? String(year) : null].filter(Boolean).join(' · ') || null,
    imageUrl: a.heroImage,
    family: familyFor(tag),
    // Width ≈ reading length; 40+ minutes is as thick as a spine gets.
    thickness: Math.min(1, Math.max(0, (a.readingMinutes || 1) / 40)),
    ribbon: a.favorited,
    finished: a.archived,
  };
}

export function LibraryShelf({
  items,
  animKey,
  header,
  empty,
  refreshControl,
}: {
  items: ItemSummary[];
  animKey: string;
  header?: ReactElement | null;
  empty?: ReactElement | null;
  refreshControl?: ReactElement<any>;
}) {
  // Everything on one run of shelves; each spine keeps the colour of its first tag.
  const groups = useMemo<ShelfGroup[]>(
    () => (items.length ? [{ key: 'all', label: '', family: familyFor(null), volumes: items.map((a) => toVolume(a, a.tags[0] ?? null)) }] : []),
    [items],
  );
  const [pulled, setPulled] = useState<Pulled | null>(null);
  const byId = useMemo(() => new Map(items.map((a) => [a.id, a])), [items]);

  const pull = (p: Omit<Pulled, 'photo' | 'plate'>) => {
    const a = byId.get(p.volume.id);
    setPulled({ ...p, plate: { number: (hash(p.volume.id) % 900) + 100, shelved: a ? shelvedOn(a.savedAt) : null } });
  };

  return (
    <>
      <ShelfWall wrap groups={groups} animKey={animKey} pulledId={pulled?.volume.id ?? null} onPull={pull} header={header} empty={empty} refreshControl={refreshControl} />
      <TakeDown
        pulled={pulled}
        onDone={() => setPulled(null)}
        renderPage={(api) => {
          const a = pulled && byId.get(pulled.volume.id);
          return a && pulled ? <ArticlePage article={a} volume={pulled.volume} api={api} /> : null;
        }}
      />
    </>
  );
}

function ArticlePage({ article: a, volume, api }: { article: ItemSummary; volume: Volume; api: PageApi }) {
  const { data: progress } = useSavedProgress(a.id);
  const pct = progress ? Math.round(progress * 100) : 0;
  const label = a.archived ? 'Read' : pct >= 98 ? 'Finished' : pct > 0 ? `${pct}% read` : 'Not started';
  const tag = a.tags[0] ?? null;

  return (
    <PageBody>
      <PageChips i={0} family={volume.family} label={tag} extra={[`${Math.max(1, a.readingMinutes)} min read`]} />
      <PageTitle i={1} title={volume.title} byline={a.author || null} />
      <PageSummary i={3} text={a.excerpt || null} />
      <PageProgress i={4} label={label} pct={a.archived ? null : pct} family={volume.family} />
      <PageCta
        i={5}
        label="Read in KAMI"
        busyLabel="Bringing it in"
        busy={api.busy}
        onPress={() => api.leave(() => router.push({ pathname: '/article/[id]', params: { id: a.id, via: 'shelf' } }))}
      />
      <PageActions
        i={6}
        actions={[
          { icon: a.favorited ? 'heart' : 'heart-outline', label: a.favorited ? 'Favorited' : 'Favorite', active: a.favorited, onPress: () => void setFavorited([a.id], !a.favorited) },
          { icon: a.archived ? 'arrow-undo-outline' : 'archive-outline', label: a.archived ? 'Move to inbox' : 'Archive', onPress: () => void setArchived([a.id], !a.archived) },
        ]}
      />
      <PageFooter i={7} source={a.siteName || null} onSource={a.url ? () => void WebBrowser.openBrowserAsync(a.url) : undefined} onPutBack={api.putBack} />
    </PageBody>
  );
}
