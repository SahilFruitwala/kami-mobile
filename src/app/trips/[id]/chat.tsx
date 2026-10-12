import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatText } from '@/components/chat-text';
import { ThemedText } from '@/components/themed-text';
import { Chip, ChipRow, Empty, IconButton, NeedsAccount } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { tripKeys, useTripChat } from '@/hooks/use-trips';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, NetworkError } from '@/lib/api/client';
import { TRIP_WRITE_TOOLS, tripsApi, type TripChat, type UIMessage } from '@/lib/api/trips';
import { serverReady } from '@/lib/server-ready';
import { storage } from '@/lib/storage';
import { describeTool, isToolPart, streamTripChat, toolName, type ToolPart } from '@/lib/trip-chat';

const MODEL_KEY = 'kami-trip-model';
const WRITE_TOOLS = new Set<string>(TRIP_WRITE_TOOLS);
const EXAMPLES = [
  '4 days here in May for two of us, around €150 a night. We love food and hate early mornings.',
  'Find three well-reviewed hotels in a walkable area.',
  'Plan day 1 around the best cafés and a short hike.',
];

function errorText(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 429) return `You've sent a lot of messages. Try again${err.retryAfter ? ` in ${Math.ceil(err.retryAfter / 60)} min` : ' later'}.`;
    return err.message;
  }
  if (err instanceof NetworkError) return 'The connection dropped before the agent finished. It may still be working: reopen this chat in a minute to see its reply.';
  return err instanceof Error && err.message ? err.message : 'The trip agent hit an error. Try again.';
}

/** The trip agent: researches, then fills in the board (web `TripChat`). Replies stream in. */
export default function TripChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  if (!serverReady) return <NeedsAccount what="Trips" />;
  return <ChatLoader id={id} />;
}

function ChatLoader({ id }: { id: string }) {
  const query = useTripChat(id);
  if (query.isPending) return <Empty icon="hourglass-outline" title="Loading…" />;
  if (query.error || !query.data) return <Empty icon="cloud-offline-outline" title="Could not load the conversation" hint={query.error?.message} />;
  if (!query.data.defaultModel) {
    return (
      <Empty
        icon="sparkles-outline"
        title="The agent isn't set up yet"
        hint="This KAMI server has no AI provider key. You can still plan by hand on the trip board."
      />
    );
  }
  return <Chat id={id} data={query.data} />;
}

function Chat({ id, data }: { id: string; data: TripChat }) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const usable = data.models.filter((m) => m.available);
  const [model, setModel] = useState(() => {
    const stored = storage.getItem(MODEL_KEY);
    return usable.some((m) => m.id === stored) ? stored! : data.defaultModel!;
  });
  const [messages, setMessages] = useState<UIMessage[]>(data.messages);
  const [streaming, setStreaming] = useState<UIMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const abort = useRef<AbortController | null>(null);
  const applied = useRef(new Set<string>());
  const scroller = useRef<ScrollView>(null);

  useEffect(() => () => abort.current?.abort(), []);

  // Refresh the board whenever a write tool finishes successfully.
  const watchWrites = (m: UIMessage) => {
    let changed = false;
    for (const p of m.parts) {
      if (!isToolPart(p) || p.state !== 'output-available' || !WRITE_TOOLS.has(toolName(p))) continue;
      if ((p.output as { ok?: boolean } | undefined)?.ok && !applied.current.has(p.toolCallId)) {
        applied.current.add(p.toolCallId);
        changed = true;
      }
    }
    if (changed) {
      void qc.invalidateQueries({ queryKey: tripKeys.detail(id) });
      void qc.invalidateQueries({ queryKey: tripKeys.list });
    }
  };

  const send = async (text: string) => {
    const value = text.trim();
    if (!value || busy) return;
    setError(null);
    setInput('');
    const mine: UIMessage = { id: `me-${Date.now()}`, role: 'user', parts: [{ type: 'text', text: value }] };
    setMessages((ms) => [...ms, mine]);
    setBusy(true);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const reply = await streamTripChat(
        id,
        value,
        model,
        (m) => {
          setStreaming(m);
          watchWrites(m);
        },
        controller.signal,
      );
      if (reply.parts.length) setMessages((ms) => [...ms, reply]);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setStreaming(null);
      setBusy(false);
      abort.current = null;
      // Keep the cached history in step for the next visit.
      void qc.invalidateQueries({ queryKey: tripKeys.chat(id) });
    }
  };

  const stop = () => abort.current?.abort();

  const pickModel = (m: string) => {
    setModel(m);
    storage.setItem(MODEL_KEY, m);
  };

  const clear = () =>
    Alert.alert('Clear this conversation?', 'The trip board stays as it is.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Clear',
        style: 'destructive',
        onPress: async () => {
          try {
            await tripsApi.clearChat(id);
            setMessages([]);
            applied.current = new Set();
            void qc.invalidateQueries({ queryKey: tripKeys.chat(id) });
          } catch (e) {
            Alert.alert('Could not clear the conversation', errorText(e));
          }
        },
      },
    ]);

  const shown = streaming ? [...messages, streaming] : messages;

  return (
    <KeyboardAvoidingView style={[styles.flex, { backgroundColor: theme.background }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 44}>
      <Stack.Screen
        options={{ headerRight: () => (messages.length && !busy ? <IconButton name="trash-outline" label="Clear conversation" onPress={clear} /> : null) }}
      />
      {usable.length > 1 ? (
        <ChipRow>
          {data.models.map((m) => (
            <Chip key={m.id} label={m.available ? m.label : `${m.label} (no key)`} selected={model === m.id} onPress={m.available && !busy ? () => pickModel(m.id) : undefined} />
          ))}
        </ChipRow>
      ) : null}
      <ScrollView
        ref={scroller}
        style={styles.flex}
        contentContainerStyle={styles.thread}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}>
        {shown.length === 0 ? (
          <View style={styles.intro}>
            <ThemedText themeColor="textSecondary">
              Tell the agent what you want from this trip. It researches hotels, places and opening hours, then fills in the trip board. You can edit everything it
              adds.
            </ThemedText>
            {!data.research ? (
              <ThemedText type="small" themeColor="textSecondary">
                Web research is off on this server, so suggestions come from the model&apos;s own knowledge.
              </ThemedText>
            ) : null}
            {EXAMPLES.map((ex) => (
              <Pressable key={ex} accessibilityRole="button" onPress={() => setInput(ex)} style={[styles.example, { borderColor: theme.border, backgroundColor: theme.backgroundElement }]}>
                <ThemedText type="small">{ex}</ThemedText>
              </Pressable>
            ))}
          </View>
        ) : (
          shown.map((m) => <Message key={m.id} message={m} />)
        )}
        {busy && !streaming?.parts.length ? (
          <View style={styles.thinking}>
            <ActivityIndicator size="small" color={theme.textSecondary} />
            <ThemedText type="small" themeColor="textSecondary">
              Thinking…
            </ThemedText>
          </View>
        ) : null}
        {error ? (
          <View style={[styles.error, { borderColor: theme.danger }]}>
            <Ionicons name="alert-circle-outline" size={16} color={theme.danger} />
            <ThemedText type="small" style={styles.flex}>
              {error}
            </ThemedText>
            <IconButton name="close" label="Dismiss error" color={theme.textSecondary} onPress={() => setError(null)} />
          </View>
        ) : null}
      </ScrollView>
      <View style={[styles.composer, { borderTopColor: theme.border, paddingBottom: Math.max(insets.bottom, Spacing.two) }]}>
        <TextInput
          value={input}
          onChangeText={setInput}
          placeholder="Ask for hotels, cafés, hikes, a day plan…"
          placeholderTextColor={theme.textSecondary}
          multiline
          maxLength={4000}
          accessibilityLabel="Message the trip agent"
          style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border }]}
        />
        {busy ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Stop" onPress={stop} style={[styles.send, { backgroundColor: theme.text }]}>
            <Ionicons name="stop" size={16} color={theme.background} />
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Send"
            disabled={!input.trim()}
            onPress={() => void send(input)}
            style={[styles.send, { backgroundColor: theme.accent, opacity: input.trim() ? 1 : 0.4 }]}>
            <Ionicons name="arrow-up" size={18} color={theme.onAccent} />
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function Message({ message }: { message: UIMessage }) {
  const theme = useTheme();
  if (message.role === 'user') {
    const text = message.parts.map((p) => (p.type === 'text' ? p.text : '')).join('\n');
    return (
      <View style={[styles.mine, { backgroundColor: theme.backgroundSelected }]}>
        <ThemedText>{text}</ThemedText>
      </View>
    );
  }
  return (
    <View style={styles.theirs}>
      {message.parts.map((part, i) => {
        if (part.type === 'text') return part.text?.trim() ? <ChatText key={i} text={part.text} /> : null;
        if (isToolPart(part)) return <ToolLine key={part.toolCallId} part={part} />;
        return null;
      })}
    </View>
  );
}

function ToolLine({ part }: { part: ToolPart }) {
  const theme = useTheme();
  const name = toolName(part);
  const output = part.state === 'output-available' ? (part.output as { error?: string } | undefined) : undefined;
  const running = part.state === 'input-streaming' || part.state === 'input-available';
  const failed = part.state === 'output-error' || typeof output?.error === 'string';
  const errorMessage = part.state === 'output-error' ? part.errorText : output?.error;
  return (
    <View style={styles.tool}>
      {running ? (
        <ActivityIndicator size="small" color={theme.textSecondary} />
      ) : (
        <Ionicons
          name={failed ? 'close-circle-outline' : 'checkmark-circle'}
          size={15}
          color={failed ? theme.textSecondary : WRITE_TOOLS.has(name) ? '#6E7D6A' : theme.accent}
        />
      )}
      <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
        {describeTool(name, (part.input ?? {}) as Record<string, unknown>)}
        {failed && errorMessage ? ` — ${errorMessage}` : ''}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  thread: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  intro: { gap: Spacing.three },
  example: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: Spacing.three },
  mine: { alignSelf: 'flex-end', maxWidth: '85%', borderRadius: 16, borderBottomRightRadius: 4, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  theirs: { gap: Spacing.two },
  tool: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  error: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1, borderRadius: 12, paddingLeft: Spacing.three },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingTop: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, maxHeight: 140, minHeight: 44, borderWidth: StyleSheet.hairlineWidth, borderRadius: 22, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 12, fontSize: 16 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
