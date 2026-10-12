import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ChatText } from '@/components/chat-text';
import { ThemedText } from '@/components/themed-text';
import { IconButton } from '@/components/ui';
import { MaxContentWidth, Radius, Spacing, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { describeError } from '@/lib/api/errors';
import type { UIMessage } from '@/lib/api/trips';
import { streamUiMessage } from '@/lib/trip-chat';

/** Turns of history sent with each message (the server keeps the last few for the model). */
const HISTORY = 40;

/**
 * A streaming AI chat that isn't stored (web `AiChat`): article chat and "Ask your library". The
 * whole conversation is sent with each turn; replies stream in. `seed` prefills the box (e.g. a
 * passage selected in the reader).
 */
export function AiChat({
  path,
  intro,
  examples,
  placeholder,
  seed,
  renderMetadata,
  headerOffset = 0,
}: {
  path: string;
  intro: string;
  examples: string[];
  placeholder: string;
  seed?: string | null;
  /** Extra content under an assistant reply, built from its metadata (Ask's sources). */
  renderMetadata?: (metadata: unknown) => ReactNode;
  /** Height above the chat (native header), so the keyboard doesn't cover the composer. */
  headerOffset?: number;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [streaming, setStreaming] = useState<UIMessage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [input, setInput] = useState(seed ?? '');
  const abort = useRef<AbortController | null>(null);
  const scroller = useRef<ScrollView>(null);
  const turn = useRef(0);

  useEffect(() => () => abort.current?.abort(), []);

  const send = async (text: string) => {
    const value = text.trim();
    if (!value || busy) return;
    setError(null);
    setInput('');
    const mine: UIMessage = { id: `me-${++turn.current}`, role: 'user', parts: [{ type: 'text', text: value }] };
    const history = [...messages, mine];
    setMessages(history);
    setBusy(true);
    const controller = new AbortController();
    abort.current = controller;
    try {
      const body = {
        messages: history.slice(-HISTORY).map((m) => ({ role: m.role, parts: m.parts.filter((p) => p.type === 'text').map((p) => ({ type: 'text', text: p.text ?? '' })) })),
      };
      const reply = await streamUiMessage(path, body, setStreaming, controller.signal);
      if (reply.parts.length) setMessages((ms) => [...ms, reply]);
    } catch (e) {
      setError(describeError(e, 'The assistant hit an error. Try again.'));
    } finally {
      setStreaming(null);
      setBusy(false);
      abort.current = null;
    }
  };

  const shown = streaming ? [...messages, streaming] : messages;

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={headerOffset}>
      <ScrollView
        ref={scroller}
        style={styles.flex}
        contentContainerStyle={styles.thread}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}>
        {shown.length === 0 ? (
          <View style={styles.intro}>
            <ThemedText type="serif" themeColor="textSoft" style={styles.introText}>
              {intro}
            </ThemedText>
            {examples.map((ex) => (
              <Pressable
                key={ex}
                accessibilityRole="button"
                onPress={() => void send(ex)}
                style={({ pressed }) => [styles.example, { borderColor: theme.border, backgroundColor: theme.surface, opacity: pressed ? 0.7 : 1 }]}>
                <Ionicons name="sparkles-outline" size={14} color={theme.textSecondary} />
                <ThemedText type="small" style={styles.flex}>
                  {ex}
                </ThemedText>
              </Pressable>
            ))}
          </View>
        ) : (
          shown.map((m) => <Message key={m.id} message={m} renderMetadata={renderMetadata} />)
        )}
        {busy && !streaming?.parts.length ? (
          <View style={styles.thinking}>
            <ActivityIndicator size="small" color={theme.textSecondary} />
            <ThemedText type="small" themeColor="textSecondary">
              Reading…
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
          placeholder={placeholder}
          placeholderTextColor={theme.textSecondary}
          multiline
          maxLength={2000}
          accessibilityLabel={placeholder}
          style={[styles.input, { color: theme.text, backgroundColor: theme.surface, borderColor: theme.border }]}
        />
        {busy ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Stop" onPress={() => abort.current?.abort()} style={[styles.send, { backgroundColor: theme.text }]}>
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

function Message({ message, renderMetadata }: { message: UIMessage; renderMetadata?: (metadata: unknown) => ReactNode }) {
  const theme = useTheme();
  const text = message.parts.map((p) => (p.type === 'text' ? (p.text ?? '') : '')).join('\n');
  if (message.role === 'user') {
    return (
      <View style={[styles.mine, { backgroundColor: theme.backgroundSelected }]}>
        <ThemedText>{text}</ThemedText>
      </View>
    );
  }
  return (
    <View style={styles.theirs}>
      {text.trim() ? <ChatText text={text} /> : null}
      {message.metadata && renderMetadata ? renderMetadata(message.metadata) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  thread: { padding: Spacing.three, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  intro: { gap: Spacing.two },
  introText: { fontFamily: Type.display, marginBottom: Spacing.two },
  example: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1, borderRadius: Radius.card, padding: Spacing.three },
  mine: { alignSelf: 'flex-end', maxWidth: '85%', borderRadius: 16, borderBottomRightRadius: 4, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  theirs: { gap: Spacing.two },
  thinking: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  error: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, borderWidth: 1, borderRadius: 12, paddingLeft: Spacing.three },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.two, paddingHorizontal: Spacing.three, paddingTop: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 44, maxHeight: 140, borderWidth: 1, borderRadius: 22, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, fontSize: 16, fontFamily: Type.sans },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
