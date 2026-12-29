import { router } from 'expo-router';

import { LinkRow, NoteText, Section, SectionFooter } from '@/components/grouped-list';
import type { KindleView } from '@/lib/api/kindle';

/**
 * Settings → Kindle: where Send to Kindle delivers. Null when the server can't send mail. A function
 * to call, not a component to mount (see grouped-list.tsx).
 */
export function kindleSection(view: KindleView | undefined) {
  if (!view?.enabled) return null;
  return (
    <Section title="Kindle">
      <LinkRow title="Kindle address" detail={view.email ?? undefined} value={view.email ? undefined : 'Not set'} onPress={() => router.push('/settings/kindle')} />
      <SectionFooter>
        <NoteText>Send saved articles to your Kindle from the reader. They arrive as EPUB documents.</NoteText>
      </SectionFooter>
    </Section>
  );
}
