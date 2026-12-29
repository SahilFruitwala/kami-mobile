import { Alert, Pressable, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { ThemedText } from '@/components/themed-text';
import { Button, Chip, ChipRow, Notice, ProgressBar, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useAllowance, type NarrationHandle } from '@/hooks/use-narration';
import { useNarrationPlayer } from '@/hooks/use-narration-player';
import type { PhoneVoiceHandle } from '@/hooks/use-phone-voice';
import { useTheme } from '@/hooks/use-theme';
import { askAiConsent } from '@/lib/ai-consent';
import { ACTIVE_NARRATION } from '@/lib/api/narration';
import { SPEEDS, clock, progressLabel, refusalCopy, words } from '@/lib/narration/format';
import type { NarrationSource, NarrationTrack, PlayableAudio } from '@/lib/narration/player';
import { NARRATION_VOICES, voiceName, type NarrationVoiceId } from '@/lib/narration/voices';
import { usePrefs } from '@/lib/prefs';

type Phone = Pick<PhoneVoiceHandle, 'supported' | 'audio' | 'progress' | 'otherVoice' | 'cancel'> & {
  listen: () => void;
  remake: () => void;
  /** Where its audio can't be saved, the article is read out loud directly. */
  aloud: { speaking: boolean; toggle: () => void };
};

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Server-made audio; null when the account has none. */
  narration: NarrationHandle | null;
  track: NarrationTrack;
  /** The phone's own voice (works offline, costs nothing). */
  phone: Phone;
};

/**
 * Listen to the article. With narration set up on the server: create audio in a chosen voice, follow
 * its progress, then play it (speed, skip, lock screen). Always offers the phone's own voice, in the same player.
 */
export function AudioSheet({ visible, onClose, narration, track, phone }: Props) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Listen">
      {visible ? (
        <View style={styles.stack}>
          {narration ? <ServerAudio narration={narration} track={track} /> : null}
          <PhoneAudio phone={phone} track={track} titled={narration !== null} />
        </View>
      ) : null}
    </Sheet>
  );
}

function ServerAudio({ narration, track }: { narration: NarrationHandle; track: NarrationTrack }) {
  const prefs = usePrefs((s) => s.prefs);
  const setPrefs = usePrefs((s) => s.setPrefs);
  const { view, loading, start, remove, refusal, clearRefusal } = narration;
  const { data: allowance } = useAllowance();
  const voice = prefs.narrationVoice;

  // The article's text goes to a voice service, so both ways of starting ask first.
  const create = async (v: NarrationVoiceId) => {
    if (!(await askAiConsent())) return;
    clearRefusal();
    setPrefs({ narrationVoice: v });
    start.mutate(v);
  };

  const resume = async () => {
    if (await askAiConsent()) start.mutate(undefined);
  };

  const confirmRecreate = (v: NarrationVoiceId) =>
    Alert.alert(`Re-create in ${voiceName(v)}?`, `This spends about ${(view?.scriptChars ?? 0).toLocaleString()} characters of allowance again and starts your listening place over.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Re-create', onPress: () => void create(v) },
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
          <Button label={start.isPending ? 'Starting…' : `Create audio with ${voiceName(voice)}`} icon="sparkles-outline" disabled={start.isPending} onPress={() => void create(voice)} />
        </>
      ) : ACTIVE_NARRATION.includes(view.state) ? (
        <Notice icon="hourglass-outline" text={`${progressLabel(view)} You can close this; it keeps going.`} />
      ) : view.state === 'paused' ? (
        <>
          <Notice icon="alert-circle-outline" text={view.pausedReason ?? 'The audio paused.'} />
          <Button label={start.isPending ? 'Starting…' : 'Resume audio'} disabled={start.isPending} onPress={() => void resume()} />
        </>
      ) : (
        <>
          {view.stale ? <Notice icon="refresh-outline" text="The text changed since this audio was made." /> : null}
          <Player track={track} view={view} source="server" />
          {view.stale ? <Button label="Re-create audio" kind="plain" icon="refresh-outline" disabled={start.isPending} onPress={() => void resume()} /> : null}
          <ThemedText type="smallBold">Voice</ThemedText>
          <VoiceChoices value={voice} onChange={(v) => setPrefs({ narrationVoice: v })} current={view.voice} />
          {voice !== view.voice ? <Button label={`Re-create in ${voiceName(voice)}`} kind="plain" onPress={() => confirmRecreate(voice)} /> : null}
          <Button label="Delete audio" kind="danger" onPress={confirmDelete} />
        </>
      )}
    </View>
  );
}

function PhoneAudio({ phone, track, titled }: { phone: Phone; track: NarrationTrack; titled: boolean }) {
  const { supported, audio, progress, aloud } = phone;
  if (!supported) {
    return (
      <Button
        label={aloud.speaking ? 'Stop phone voice' : "Read with this phone's voice"}
        kind="plain"
        icon={aloud.speaking ? 'stop-circle-outline' : 'headset-outline'}
        onPress={aloud.toggle}
      />
    );
  }
  if (progress !== null) {
    return (
      <>
        <Notice icon="hourglass-outline" text={`Getting this phone's voice ready… ${Math.round(progress * 100)}%`} />
        <Button label="Cancel" kind="plain" onPress={phone.cancel} />
      </>
    );
  }
  if (!audio) return <Button label="Listen with this phone's voice" kind="plain" icon="headset-outline" onPress={phone.listen} />;
  return (
    <>
      {titled ? <ThemedText type="smallBold">This phone’s voice</ThemedText> : null}
      <Player track={track} view={audio} source="phone" />
      {phone.otherVoice ? <Button label="Use the voice picked in Settings" kind="plain" icon="refresh-outline" onPress={phone.remake} /> : null}
    </>
  );
}

function VoiceChoices({ value, onChange, current }: { value: NarrationVoiceId; onChange: (v: NarrationVoiceId) => void; current?: NarrationVoiceId }) {
  return (
    <ChipRow flush>
      {NARRATION_VOICES.map((v) => (
        <Chip key={v.id} label={`${v.name} · ${v.accent}${current === v.id ? ' (current)' : ''}`} selected={value === v.id} onPress={() => onChange(v.id)} />
      ))}
    </ChipRow>
  );
}

type PlayerProps = { track: NarrationTrack; view: PlayableAudio; source: NarrationSource };

function Player({ track, view, source }: PlayerProps) {
  const theme = useTheme();
  const speed = usePrefs((s) => s.prefs.narrationSpeed);
  const player = useNarrationPlayer(track, view, source);
  const { mine, playing, loading, time, duration } = player;
  const waiting = loading && !playing;
  const canSkip = mine && !loading;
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
        <Control name="play-back-outline" label="Back 15 seconds" disabled={!canSkip} onPress={() => player.skip(-15)} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          disabled={waiting}
          onPress={playing ? player.pause : player.play}
          style={[styles.play, { backgroundColor: theme.accent, opacity: waiting ? 0.5 : 1 }]}>
          <Ionicons name={waiting ? 'hourglass-outline' : playing ? 'pause' : 'play'} size={28} color={theme.onAccent} />
        </Pressable>
        <Control name="play-forward-outline" label="Forward 30 seconds" disabled={!canSkip} onPress={() => player.skip(30)} />
      </View>
      {player.error ? <Notice icon="alert-circle-outline" text={player.error} /> : null}
      <ChipRow flush>
        {SPEEDS.map((s) => (
          <Chip key={s} label={`${s}×`} selected={speed === s} onPress={() => usePrefs.getState().setPrefs({ narrationSpeed: s })} />
        ))}
      </ChipRow>
    </View>
  );
}

function Control({ name, label, disabled, onPress }: { name: keyof typeof Ionicons.glyphMap; label: string; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={8} disabled={disabled} onPress={onPress} style={[styles.control, disabled && { opacity: 0.4 }]}>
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
