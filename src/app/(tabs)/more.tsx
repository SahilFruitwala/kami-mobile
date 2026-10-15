import { router } from 'expo-router';

import { GroupedList, LinkRow, Section } from '@/components/grouped-list';
import { Screen } from '@/components/ui';
import { useAiStatus } from '@/hooks/use-ai';
import { useFailedWrites, usePendingWrites } from '@/hooks/use-library';

/** Everything that isn't one of the four main tabs. */
export default function MoreScreen() {
  const { data: failed } = useFailedWrites();
  const { data: pending } = usePendingWrites();
  const issues = failed?.length ?? 0;
  const ai = useAiStatus();

  return (
    <Screen title="More" eyebrow="Trips, extracts and settings" icon="compass-outline">
      <GroupedList>
        {ai.enabled ? (
          <Section title="AI">
            <LinkRow title="Ask your library" detail="Cited answers from what you've saved" onPress={() => router.push('/ai/ask')} />
            <LinkRow title="Your week in reading" detail="A short look back at the past seven days" onPress={() => router.push('/ai/recap')} />
            <LinkRow title="Feed digest" detail="What's worth reading in your unread pile" onPress={() => router.push('/ai/digest')} />
          </Section>
        ) : null}
        <Section>
          <LinkRow title="Trips" detail="Plan with a board and an agent" onPress={() => router.push('/trips')} />
          <LinkRow title="Extracts" detail="Ask a page a question, keep the answers" onPress={() => router.push('/extracts')} />
        </Section>
        <Section>
          <LinkRow title="Folders & tags" onPress={() => router.push('/library/organize')} />
          <LinkRow title="Manage feeds" onPress={() => router.push('/feeds/manage')} />
        </Section>
        <Section>
          <LinkRow
            title="Sync issues"
            value={issues ? `${issues} failed` : pending ? `${pending} waiting` : undefined}
            onPress={() => router.push('/sync-issues')}
          />
          <LinkRow title="Settings" onPress={() => router.push('/settings')} />
        </Section>
      </GroupedList>
    </Screen>
  );
}
