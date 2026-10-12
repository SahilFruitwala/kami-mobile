import { router } from 'expo-router';
import { useMemo, useState, type ReactElement } from 'react';

import { Families, familyFor, hash, type Family } from '@/constants/shelf';
import { useShelfItemActions } from '@/hooks/use-shelf-item-actions';
import type { ItemStatus, ShelfCard } from '@/lib/api/types';
import { SHELF_SEGMENTS, formatDate, statusText } from '@/lib/shelves';
import { PageActions, PageBody, PageChips, PageCta, PageFooter, PageProgress, PageSummary, PageTitle } from './page';
import { ShelfWall, type ShelfGroup } from './shelf-row';
import { TakeDown, type PageApi, type Pulled } from './take-down';
import type { Medium, Volume } from './volume';

export type MediaTab = 'movie' | 'tv' | 'book';

/** Movies are VHS tapes, series are DVD box sets, books are books. */
export const MEDIUM: Record<MediaTab, Medium> = { movie: 'vhs', tv: 'dvd', book: 'book' };

const ORDER: ItemStatus[] = ['in_progress', 'to_try', 'done', 'abandoned'];
/** Books sit on one colour per shelf, like a topic; tapes and discs each keep their own sleeve. */
const STATUS_FAMILY: Record<ItemStatus, Family> = { in_progress: Families[3], to_try: Families[0], done: Families[6], abandoned: Families[8] };

function toVolume(tab: MediaTab, c: ShelfCard): Volume {
  const year = c.year ? String(c.year) : null;
  return {
    id: c.id,
    medium: MEDIUM[tab],
    title: c.title,
    byline: c.subtitle ?? year,
    meta: tab === 'tv' && c.totalEpisodes ? [year, `${c.totalEpisodes} ep`].filter(Boolean).join(' · ') : year,
    imageUrl: c.imageUrl,
    family: tab === 'book' ? STATUS_FAMILY[c.status] : familyFor(c.title),
    // DVD box sets get wider with more episodes; books with more progress look no different.
    thickness: tab === 'tv' ? Math.min(1, (c.totalEpisodes ?? 10) / 60) : 0.25 + (hash(c.id) % 50) / 100,
    finished: c.status === 'done',
    faded: c.status === 'abandoned',
  };
}

function group(tab: MediaTab, items: ShelfCard[], status: ItemStatus | null): ShelfGroup[] {
  const statuses = status ? [status] : ORDER;
  return statuses
    .map((st) => ({
      key: st,
      label: statusText(tab, st),
      family: STATUS_FAMILY[st],
      volumes: items.filter((c) => c.status === st).map((c) => toVolume(tab, c)),
    }))
    .filter((g) => g.volumes.length);
}

export function MediaShelf({
  tab,
  items,
  status,
  animKey,
  header,
  empty,
  refreshControl,
}: {
  tab: MediaTab;
  items: ShelfCard[];
  status: ItemStatus | null;
  animKey: string;
  header?: ReactElement | null;
  empty?: ReactElement | null;
  refreshControl?: ReactElement<any>;
}) {
  const groups = useMemo(() => group(tab, items, status), [tab, items, status]);
  const byId = useMemo(() => new Map(items.map((c) => [c.id, c])), [items]);
  const [pulled, setPulled] = useState<Pulled | null>(null);

  const pull = (p: Omit<Pulled, 'photo' | 'plate'>) => {
    const c = byId.get(p.volume.id);
    setPulled({ ...p, photo: tab === 'book', plate: { number: (hash(p.volume.id) % 900) + 100, shelved: c ? formatDate(c.createdAt) : null } });
  };

  return (
    <>
      <ShelfWall
        groups={groups}
        animKey={animKey}
        pulledId={pulled?.volume.id ?? null}
        onPull={pull}
        header={header}
        empty={empty}
        refreshControl={refreshControl}
      />
      <TakeDown
        pulled={pulled}
        onDone={() => setPulled(null)}
        renderPage={(api) => {
          const c = pulled && byId.get(pulled.volume.id);
          return c && pulled ? <MediaPage tab={tab} card={c} volume={pulled.volume} api={api} /> : null;
        }}
      />
    </>
  );
}

function MediaPage({ tab, card: c, volume, api }: { tab: MediaTab; card: ShelfCard; volume: Volume; api: PageApi }) {
  const { setDone, remove, busy, labels } = useShelfItemActions(tab, c);
  const done = c.status === 'done';

  const pct =
    tab === 'tv' && c.totalEpisodes ? ((c.episodesWatched ?? 0) / c.totalEpisodes) * 100 : tab === 'book' ? (c.progressPercent ?? 0) : null;
  const progress =
    tab === 'tv' && (c.episodesWatched || c.totalEpisodes)
      ? `${c.episodesWatched ?? 0}${c.totalEpisodes ? ` / ${c.totalEpisodes}` : ''} episodes${c.lastEpisode ? ` · last ${c.lastEpisode}` : ''}`
      : tab === 'book' && c.progressPercent
        ? `${c.progressPercent}% read`
        : statusText(tab, c.status);

  const busyLabel = tab === 'movie' ? 'Rewinding…' : tab === 'tv' ? 'Loading disc…' : 'Bringing it in';
  const cta = tab === 'movie' ? 'Press play' : tab === 'tv' ? 'Open episodes' : 'Open book';

  return (
    <PageBody>
      <PageChips i={0} family={volume.family} label={statusText(tab, c.status)} extra={[c.year ? String(c.year) : '']} />
      <PageTitle i={1} title={c.title} byline={c.subtitle} />
      <PageSummary i={3} text={c.overview} />
      <PageProgress i={4} label={progress} pct={done ? 100 : pct} family={volume.family} />
      <PageCta
        i={5}
        label={cta}
        busyLabel={busyLabel}
        busy={api.busy}
        onPress={() => api.leave(() => router.push({ pathname: '/shelves/[kind]/[id]', params: { kind: SHELF_SEGMENTS[tab], id: c.id, via: 'shelf' } }))}
      />
      <PageActions
        i={6}
        actions={[
          { icon: done ? 'refresh-outline' : 'checkmark-circle-outline', label: done ? labels.markTry : labels.markDone, onPress: () => !busy && setDone(!done) },
          { icon: 'trash-outline', label: 'Remove', onPress: () => remove(api.putBack) },
        ]}
      />
      <PageFooter i={7} source={c.completedAt ? `${labels.done} ${formatDate(c.completedAt)}` : null} onPutBack={api.putBack} />
    </PageBody>
  );
}
