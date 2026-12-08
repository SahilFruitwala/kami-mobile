import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Notice, ProgressBar, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAllowance, type NarrationHandle } from '@/hooks/use-narration';
import type { useNarrationPlayer } from '@/hooks/use-narration-player';
import { useTheme } from '@/hooks/use-theme';
import { ACTIVE_NARRATION } from '@/lib/api/narration';
import { SPEEDS, clock, progressLabel, refusalCopy, words } from '@/lib/narration/format';
import { NARRATION_VOICES, voiceName, type NarrationVoiceId } from '@/lib/narration/voices';
import { usePrefs } from '@/lib/prefs';

type Props = {
  visible: boolean;
  onClose: () => void;
  narration: NarrationHandle;
  player: ReturnType<typeof useNarrationPlayer>;
  /** Read with the phone's own voice instead (works offline, costs nothing). */
  deviceVoice: { speaking: boolean; toggle: () => void };
};

/**
 * Listen to the article. With narration set up on the server: create audio in a chosen voice, follow
 * its progress, then play it (speed, skip, lock screen). Always offers the phone's own voice.
 */
export function AudioSheet({ visible, onClose, narration, player, deviceVoice }: Props) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Listen">
      {visible ? <Audio narration={narration} player={player} deviceVoice={deviceVoice} /> : null}
    </Sheet>
  );
}

function Audio({ narration, player, deviceVoice }: Omit<Props, 'visible' | 'onClose'>) {
  const prefs = usePrefs((s) => s.prefs);
  const setPrefs = usePrefs((s) => s.setPrefs);
  const { view, loading, start, remove, refusal, clearRefusal } = narration;
  const { data: allowance } = useAllowance();
  const voice = prefs.narrationVoice;

  const create = (v: NarrationVoiceId) => {
    clearRefusal();
    setPrefs({ narrationVoice: v });
    start.mutate(v);
  };

  const confirmRecreate = (v: NarrationVoiceId) =>
    Alert.alert(`Re-create in ${voiceName(v)}?`, `This spends about ${(view?.scriptChars ?? 0).toLocaleString()} characters of allowance again and starts your listening place over.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Re-create', onPress: () => create(v) },
    ]);

  const confirmDelete = () =>
    Alert.alert('Delete this audio?', 'You can create it again later.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => remove.mutate() },
    ]);

  const refusalText = refusal ? refusalCopy(refusal) : null;

  return (
    <View style={styles.stack}>
      {refusalText ? (
        <View style={styles.stack}>
          <ThemedText type="smallBold">{refusalText.title}</ThemedText>
          <ThemedText themeColor="textSecondary">{refusalText.body}</ThemedText>
        </View>
      ) : null}

      {loading ? (
        <ThemedText themeColor="textSecondary">Checking for audio…</ThemedText>
      ) : view == null ? (
        <>
          <ThemedText themeColor="textSecondary">Narrated by a natural voice, kept for this article and playable on any device.</ThemedText>
          <VoiceChoices value={voice} onChange={(v) => setPrefs({ narrationVoice: v })} />
          {allowance?.enabled ? (
            <Notice icon="musical-notes-outline" text={allowance.available > 0 ? `About ${words(allowance.available).toLocaleString()} words of narration left.` : 'No narration allowance yet.'} />
          ) : null}
          <Button label={start.isPending ? 'Starting…' : `Create audio with ${voiceName(voice)}`} icon="sparkles-outline" disabled={start.isPending} onPress={() => create(voice)} />
        </>
      ) : ACTIVE_NARRATION.includes(view.state) ? (
        <Notice icon="hourglass-outline" text={`${progressLabel(view)} You can close this; it keeps going.`} />
      ) : view.state === 'paused' ? (
        <>
          <Notice icon="alert-circle-outline" text={view.pausedReason ?? 'The audio paused.'} />
          <Button label={start.isPending ? 'Starting…' : 'Resume audio'} disabled={start.isPending} onPress={() => start.mutate(undefined)} />
        </>
      ) : (
        <>
          {view.stale ? <Notice icon="refresh-outline" text="The text changed since this audio was made." /> : null}
          <Player player={player} speed={prefs.narrationSpeed} onSpeed={(n) => setPrefs({ narrationSpeed: n })} />
          {view.stale ? <Button label="Re-create audio" kind="plain" icon="refresh-outline" disabled={start.isPending} onPress={() => start.mutate(undefined)} /> : null}
          <ThemedText type="smallBold">Voice</ThemedText>
          <VoiceChoices value={voice} onChange={(v) => setPrefs({ narrationVoice: v })} current={view.voice} />
          {voice !== view.voice ? <Button label={`Re-create in ${voiceName(voice)}`} kind="plain" onPress={() => confirmRecreate(voice)} /> : null}
          <Button label="Delete audio" kind="danger" onPress={confirmDelete} />
        </>
      )}

      <Button
        label={deviceVoice.speaking ? 'Stop phone voice' : "Read with this phone's voice"}
        kind="plain"
        icon={deviceVoice.speaking ? 'stop-circle-outline' : 'headset-outline'}
        onPress={deviceVoice.toggle}
      />
    </View>
  );
}

function VoiceChoices({ value, onChange, current }: { value: NarrationVoiceId; onChange: (v: NarrationVoiceId) => void; current?: NarrationVoiceId }) {
  return (
    <ChipRow>
      {NARRATION_VOICES.map((v) => (
        <Chip key={v.id} label={`${v.name} · ${v.accent}${current === v.id ? ' (current)' : ''}`} selected={value === v.id} onPress={() => onChange(v.id)} />
      ))}
    </ChipRow>
  );
}

function Player({ player, speed, onSpeed }: { player: ReturnType<typeof useNarrationPlayer>; speed: number; onSpeed: (n: number) => void }) {
  const theme = useTheme();
  const { playing, loading, time, duration } = player;
  const fraction = duration > 0 ? Math.min(1, time / duration) : 0;
  return (
    <View style={styles.stack}>
      <ProgressBar value={fraction} height={4} />
      <View style={styles.times}>
        <ThemedText type="caption" themeColor="textSecondary">
          {clock(time)}
        </ThemedText>
        <ThemedText type="caption" themeColor="textSecondary">
          {clock(duration)}
        </ThemedText>
      </View>
      <View style={styles.controls}>
        <Control name="play-back-outline" label="Back 15 seconds" onPress={() => player.skip(-15)} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          disabled={loading}
          onPress={() => (playing ? player.pause() : void player.play())}
          style={[styles.play, { backgroundColor: theme.accent, opacity: loading ? 0.5 : 1 }]}>
          <Ionicons name={loading ? 'hourglass-outline' : playing ? 'pause' : 'play'} size={28} color={theme.onAccent} />
        </Pressable>
        <Control name="play-forward-outline" label="Forward 30 seconds" onPress={() => player.skip(30)} />
      </View>
      {player.error ? <Notice icon="alert-circle-outline" text={player.error} /> : null}
      <ChipRow>
        {SPEEDS.map((s) => (
          <Chip key={s} label={`${s}×`} selected={speed === s} onPress={() => onSpeed(s)} />
        ))}
      </ChipRow>
    </View>
  );
}

function Control({ name, label, onPress }: { name: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} onPress={onPress} style={styles.control}>
      <Ionicons name={name} size={28} color={theme.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stack: { gap: Spacing.three },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: Spacing.five },
  control: { padding: Spacing.two },
  play: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center' },
});
