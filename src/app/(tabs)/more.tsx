import { router } from 'expo-router';

import { GroupedList, LinkRow, Section } from '@/components/grouped-list';
import { Screen } from '@/components/ui';
import { useFailedWrites, usePendingWrites } from '@/hooks/use-library';

/** Everything that isn't one of the four main tabs. Trips and Extracts join this list when they are built. */
export default function MoreScreen() {
  const { data: failed } = useFailedWrites();
  const { data: pending } = usePendingWrites();
  const issues = failed?.length ?? 0;

  return (
    <Screen title="More">
      <GroupedList>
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
