import { useNextInUpNext } from '@/hooks/use-collections';
import { useDbQuery } from '@/hooks/use-library';
import { nextInInbox } from '@/lib/next-article';

export type NextArticle = { id: string; title: string; label: string };

/** What to read after this article: the rest of Up Next when it is in there, else the inbox in order (web: "Next up"). */
export function useNextArticle(id: string): NextArticle | null {
  const { data: planned } = useNextInUpNext(id);
  const { data: queued } = useDbQuery(() => nextInInbox(id), [id], ['items']);
  if (planned === undefined) return null;
  if (planned) return { id: planned.article.id, title: planned.article.title, label: `Next in ${planned.collection.name}` };
  return queued ? { ...queued, label: 'Next up' } : null;
}
