import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RequireServer } from '@/components/require-server';
import { ThemedText } from '@/components/themed-text';
import { showToast } from '@/components/toast';
import { Button, Chip, Empty, Field, IconButton } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useForgetShelf, useManageSharedShelf, useSharedShelf, useShelfActivity } from '@/hooks/use-shared-shelves';
import { useTheme } from '@/hooks/use-theme';
import { API_URL } from '@/lib/api/client';
import { describeError } from '@/lib/api/errors';
import type { ShelfTab } from '@/lib/api/types';
import { capitalize } from '@/lib/format';
import {
  MAX_MEMBERS,
  MAX_SHELF_NAME,
  activityText,
  activityTime,
  formatJoinCode,
  inviteUrl,
  joinedOn,
  type SharedShelfDetail,
} from '@/lib/shelf-sharing';
import { openSupport } from '@/lib/site-pages';
import { tabFromSegment } from '@/lib/shelves';

type Member = SharedShelfDetail['members'][number];

const fail = (title: string) => (e: unknown) => Alert.alert(title, describeError(e));

function confirm(title: string, message: string, action: string, onConfirm: () => void, destructive = true) {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    { text: action, style: destructive ? 'destructive' : 'default', onPress: onConfirm },
  ]);
}

const toOwnShelf = (tab: ShelfTab) => router.dismissTo({ pathname: '/shelves', params: { tab, shelf: '' } });

/** Everything about a shared shelf itself: who is on it, inviting, what happened, leaving (web `SharedShelfDialog`). */
export default function SharedShelfScreen() {
  const theme = useTheme();
  const { id, tab } = useLocalSearchParams<{ id: string; tab?: string }>();
  return (
    <KeyboardAvoidingView style={[styles.flex, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={96}>
      <RequireServer what="Shared shelves">
        <Loader id={id} tab={tabFromSegment(tab) ?? 'movie'} />
      </RequireServer>
    </KeyboardAvoidingView>
  );
}

function Loader({ id, tab }: { id: string; tab: ShelfTab }) {
  const insets = useSafeAreaInsets();
  const { data: shelf, error, isFetching, refetch } = useSharedShelf(id);
  const forget = useForgetShelf();
  const [view, setView] = useState<'people' | 'activity'>('people');
  const [leaving, setLeaving] = useState(false);

  // Removed from it, or it was deleted, while looking at it. The shelf page says so.
  const lost = shelf === null && !leaving;
  useEffect(() => {
    if (lost) router.dismissTo({ pathname: '/shelves', params: { tab, shelf: id } });
  }, [lost, tab, id]);

  if (!shelf) {
    if (leaving) return null;
    if (!error) return <Empty icon="hourglass-outline" title="Loading…" />;
    return (
      <View style={styles.flex}>
        <Empty icon="cloud-offline-outline" title="Couldn’t open this shelf" hint={describeError(error)} />
        <Button label="Try again" kind="plain" onPress={() => void refetch()} disabled={isFetching} style={styles.retry} />
      </View>
    );
  }

  const gone = (message: string) => {
    setLeaving(true);
    toOwnShelf(shelf.type);
    forget(shelf.id);
    showToast(message);
  };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + Spacing.five }]}>
      <ThemedText type="title">{shelf.name}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        Everyone here can add, change and remove things, and shares the same notes and progress. Nothing else in anyone’s library is shared.
      </ThemedText>
      <View style={styles.wrap}>
        <Chip label="People" selected={view === 'people'} onPress={() => setView('people')} />
        <Chip label="Activity" selected={view === 'activity'} onPress={() => setView('activity')} />
      </View>
      {view === 'people' ? <People shelf={shelf} onGone={gone} /> : <Activity shelf={shelf} />}
    </ScrollView>
  );
}

function People({ shelf, onGone }: { shelf: SharedShelfDetail; onGone: (message: string) => void }) {
  const theme = useTheme();
  const { leave, remove, removeMember } = useManageSharedShelf(shelf.id);
  const isOwner = shelf.role === 'owner';
  // People without a name all read "A member", so say when they joined, to the second:
  // a link sent to a group is often opened by several at once.
  const names = shelf.members.map((m) => m.name);
  const joinedText = (m: Member) => joinedOn(m.joinedAt, names.indexOf(m.name) !== names.lastIndexOf(m.name));

  const onRemoveMember = (m: Member) =>
    confirm(
      `Remove ${m.name} from “${shelf.name}”?`,
      `They ${joinedText(m)}. They lose access straight away. What they added stays.${shelf.code ? ' The join code is replaced, so the old link stops working for everyone.' : ''}`,
      'Remove',
      () =>
        removeMember.mutate(m.id, {
          onSuccess: ({ removed, codeReplaced }) => {
            const said = removed ? `Removed ${m.name}` : `${m.name} had already left`;
            showToast(codeReplaced ? `${said}. There’s a new code.` : said);
          },
          onError: fail("Couldn't remove them"),
        }),
    );

  const onLeave = () =>
    confirm(`Leave “${shelf.name}”?`, 'You won’t see it any more. What you added stays on it.', 'Leave', () =>
      leave.mutate(undefined, { onSuccess: () => onGone(`Left “${shelf.name}”`), onError: fail("Couldn't leave the shelf") }),
    );

  const onDelete = () =>
    confirm(
      `Delete “${shelf.name}” for everyone?`,
      `The shelf and the ${shelf.itemCount} ${shelf.itemCount === 1 ? 'thing' : 'things'} on it, with notes and progress, are deleted for good. This can’t be undone.`,
      'Delete shelf',
      () => remove.mutate(undefined, { onSuccess: () => onGone(`Deleted “${shelf.name}”`), onError: fail("Couldn't delete the shelf") }),
    );

  return (
    <>
      <View>
        {shelf.members.map((m) => (
          <View key={m.id} style={[styles.member, { borderBottomColor: theme.border }]}>
            <View style={[styles.initial, { backgroundColor: theme.backgroundSelected }]} accessible={false}>
              <ThemedText type="serif" accessible={false} accessibilityElementsHidden importantForAccessibility="no">{m.name.charAt(0).toUpperCase()}</ThemedText>
            </View>
            <View style={styles.flex}>
              <ThemedText>
                {m.name}
                {m.isYou ? <ThemedText themeColor="textSecondary"> (you)</ThemedText> : null}
              </ThemedText>
              <ThemedText type="caption" themeColor="textSecondary">
                {capitalize(joinedText(m))}
              </ThemedText>
            </View>
            <ThemedText type="caption" themeColor="textSecondary">
              {m.role === 'owner' ? 'Owner' : 'Editor'}
            </ThemedText>
            {isOwner && !m.isYou ? (
              <IconButton
                name="person-remove-outline"
                label={`Remove ${m.name}, ${joinedText(m)}`}
                color={theme.textSecondary}
                onPress={() => !removeMember.isPending && onRemoveMember(m)}
              />
            ) : null}
          </View>
        ))}
      </View>
      {isOwner ? (
        <>
          <Invite shelf={shelf} />
          <Rename shelf={shelf} />
          <Button icon="trash-outline" kind="danger" label="Delete shelf" disabled={remove.isPending} onPress={onDelete} />
        </>
      ) : (
        <Button icon="log-out-outline" kind="danger" label="Leave shelf" disabled={leave.isPending} onPress={onLeave} />
      )}
      <Button icon="flag-outline" kind="plain" label="Report a problem with this shelf" onPress={openSupport} />
    </>
  );
}

const Block = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={styles.block}>
    <ThemedText type="smallBold" accessibilityRole="header">
      {title}
    </ThemedText>
    {children}
  </View>
);

function Invite({ shelf }: { shelf: SharedShelfDetail }) {
  const { newCode, revokeCode } = useManageSharedShelf(shelf.id);
  const busy = newCode.isPending || revokeCode.isPending;

  if (!shelf.sharingOn) {
    return (
      <Block title="Invite people">
        <ThemedText type="small" themeColor="textSecondary">
          Sharing is switched off for your account, so only you can see this shelf and no one can join. Nothing has been deleted.
        </ThemedText>
      </Block>
    );
  }
  if (!shelf.code) {
    return (
      <Block title="Invite people">
        <ThemedText type="small" themeColor="textSecondary">
          No one can join right now. Make a link to invite people; you can turn it off again.
        </ThemedText>
        <Button
          label={newCode.isPending ? 'Making a link…' : 'Make an invite link'}
          disabled={busy}
          onPress={() => newCode.mutate(undefined, { onError: fail("Couldn't make a link") })}
        />
      </Block>
    );
  }

  const code = formatJoinCode(shelf.code);
  const link = inviteUrl(API_URL, shelf.code);
  const copy = (text: string, what: string) =>
    Clipboard.setStringAsync(text)
      .then(() => showToast(`Copied the ${what}`))
      .catch(() => showToast(`Couldn't copy the ${what}`));
  const replace = () =>
    confirm(
      'Replace the invite link and code?',
      'The current ones stop working. People already on the shelf stay.',
      'Replace',
      () => newCode.mutate(undefined, { onError: fail("Couldn't replace it") }),
      false,
    );
  const turnOff = () =>
    revokeCode.mutate(undefined, { onSuccess: () => showToast('Invite turned off'), onError: fail("Couldn't turn it off") });

  return (
    <Block title="Invite people">
      <ThemedText type="small" themeColor="textSecondary">
        {shelf.memberCount >= MAX_MEMBERS
          ? `The shelf is full: it can have ${MAX_MEMBERS} people.`
          : 'Anyone signed in to KAMI with this link or code can join and edit, so send it only to people you trust.'}
      </ThemedText>
      <Button icon="share-outline" label="Share invite link" onPress={() => void Share.share({ message: link }).catch(() => undefined)} />
      <ThemedText selectable style={styles.code} accessibilityLabel={`Join code ${code.split('').join(' ')}`}>
        {code}
      </ThemedText>
      <View style={styles.wrap}>
        <Button label="Copy link" icon="link-outline" kind="plain" onPress={() => void copy(link, 'link')} style={styles.flex} />
        <Button label="Copy code" icon="copy-outline" kind="plain" onPress={() => void copy(code, 'code')} style={styles.flex} />
      </View>
      <ThemedText type="caption" themeColor="textSecondary">
        To use the code, open {API_URL.replace(/^https?:\/\//, '')}/shelves/join, or tap + on Shelves in the app.
      </ThemedText>
      <View style={styles.wrap}>
        <Button label="Replace" icon="refresh" kind="plain" disabled={busy} onPress={replace} style={styles.flex} />
        <Button label="Turn off invite" kind="plain" disabled={busy} onPress={turnOff} style={styles.flex} />
      </View>
    </Block>
  );
}

function Rename({ shelf }: { shelf: SharedShelfDetail }) {
  const { rename } = useManageSharedShelf(shelf.id);
  // Null until typed in, so it follows the saved name, and typing survives a refetch.
  const [typed, setTyped] = useState<string | null>(null);
  const name = typed ?? shelf.name;
  const changed = name.trim() !== '' && name.trim() !== shelf.name;
  const submit = () => {
    if (!changed || rename.isPending) return;
    rename.mutate(name.trim(), {
      onSuccess: () => {
        setTyped((now) => (now === name ? null : now));
        showToast('Renamed the shelf');
      },
      onError: fail("Couldn't rename it"),
    });
  };
  return (
    <Block title="Shelf name">
      <View style={styles.wrap}>
        <Field
          accessibilityLabel="Shelf name"
          value={name}
          onChangeText={setTyped}
          maxLength={MAX_SHELF_NAME}
          autoCapitalize="sentences"
          returnKeyType="done"
          onSubmitEditing={submit}
          style={styles.flex}
        />
        <Button label="Rename" kind="plain" disabled={!changed || rename.isPending} onPress={submit} />
      </View>
    </Block>
  );
}

const PAGE = 20;
const MOST = 100;

function Activity({ shelf }: { shelf: SharedShelfDetail }) {
  const theme = useTheme();
  const [limit, setLimit] = useState(PAGE);
  const { data: entries, error, isFetching, refetch } = useShelfActivity(shelf.id, limit);

  if (!entries) {
    return error ? (
      <>
        <ThemedText type="small" themeColor="textSecondary" accessibilityRole="alert">
          {describeError(error, "Couldn't load the activity.")}
        </ThemedText>
        <Button label="Try again" kind="plain" onPress={() => void refetch()} disabled={isFetching} />
      </>
    ) : (
      <ThemedText type="small" themeColor="textSecondary">
        Loading…
      </ThemedText>
    );
  }
  return (
    <View>
      {entries.map((a) => (
        <View key={a.id} style={[styles.entry, { borderBottomColor: theme.border }]}>
          <ThemedText type="small">
            <ThemedText type="smallBold">{a.actor.isYou ? 'You' : a.actor.name}</ThemedText> {activityText(shelf.type, a)}
          </ThemedText>
          <ThemedText type="caption" themeColor="textSecondary">
            {activityTime(a.at)}
          </ThemedText>
        </View>
      ))}
      {entries.length >= limit && limit < MOST ? (
        <Button label="Show more" kind="plain" disabled={isFetching} onPress={() => setLimit((n) => Math.min(MOST, n + PAGE))} style={styles.more} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  retry: { alignSelf: 'center', marginBottom: Spacing.five },
  body: { padding: Spacing.three, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  wrap: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  member: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  initial: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  block: { gap: Spacing.two },
  code: { textAlign: 'center', letterSpacing: 1.5, paddingVertical: Spacing.two },
  entry: { gap: 2, paddingVertical: Spacing.two, borderBottomWidth: StyleSheet.hairlineWidth },
  more: { marginTop: Spacing.two },
});
