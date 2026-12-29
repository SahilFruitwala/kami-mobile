import { Picker, Slider, Switch } from '@expo/ui';

import { ControlRow, GroupedList, InfoRow, NoteText, Section, SectionFooter } from '@/components/grouped-list';
import { HIGHLIGHT_INKS, PAPER_TONES } from '@/constants/theme';
import { useAiStatus } from '@/hooks/use-ai';
import { useAllowance } from '@/hooks/use-narration';
import { useVoices } from '@/hooks/use-voices';
import { SPEEDS, words } from '@/lib/narration/format';
import { phoneAudioSupported } from '@/lib/narration/phone';
import { NARRATION_VOICES } from '@/lib/narration/voices';
import { capitalize } from '@/lib/format';
import { FONT_SIZE, LINE_HEIGHTS, READER_FONT_IDS, READER_FONTS, TTS_RATE, usePrefs } from '@/lib/prefs';
import { READER_WIDTHS } from '@/lib/reader-width';

/** Reader defaults — the same preferences the in-article `Aa` panel changes. */
export default function ReaderSettingsScreen() {
  const prefs = usePrefs((s) => s.prefs);
  const { setPrefs } = usePrefs.getState();
  const { data: voices } = useVoices();
  const { narration } = useAiStatus();
  const { data: allowance } = useAllowance(narration);
  // A voice that was uninstalled falls back to the system default.
  const voice = voices?.some((v) => v.id === prefs.ttsVoice) ? prefs.ttsVoice! : '';
  // One speed for everything the player plays.
  const speed = (
    <ControlRow title="Playback speed">
      <Picker selectedValue={String(prefs.narrationSpeed)} onValueChange={(v) => setPrefs({ narrationSpeed: Number(v) })}>
        {SPEEDS.map((n) => (
          <Picker.Item key={n} label={`${n}×`} value={String(n)} />
        ))}
      </Picker>
    </ControlRow>
  );

  return (
    <GroupedList>
      <Section title="Page">
        <ControlRow title="Paper">
          <Picker selectedValue={prefs.paper} onValueChange={(paper) => setPrefs({ paper })}>
            {PAPER_TONES.map((p) => (
              <Picker.Item key={p} label={capitalize(p)} value={p} />
            ))}
          </Picker>
        </ControlRow>
        <ControlRow title="Font">
          <Picker selectedValue={prefs.font} onValueChange={(font) => setPrefs({ font })}>
            {READER_FONT_IDS.map((f) => (
              <Picker.Item key={f} label={READER_FONTS[f].label} value={f} />
            ))}
          </Picker>
        </ControlRow>
        <ControlRow title="Line spacing">
          <Picker selectedValue={prefs.lineHeight} onValueChange={(lineHeight) => setPrefs({ lineHeight })}>
            {LINE_HEIGHTS.map((l) => (
              <Picker.Item key={l.value} label={l.label} value={l.value} />
            ))}
          </Picker>
        </ControlRow>
        <ControlRow title="Column width">
          <Picker selectedValue={prefs.columnWidth} onValueChange={(columnWidth) => setPrefs({ columnWidth })}>
            {READER_WIDTHS.map((w, i) => (
              <Picker.Item key={w.label} label={w.label} value={i} />
            ))}
          </Picker>
        </ControlRow>
      </Section>

      <Section title="Text size">
        <InfoRow title="Size" value={`${prefs.fontSize} pt`} />
        <Slider
          value={prefs.fontSize}
          min={FONT_SIZE.min}
          max={FONT_SIZE.max}
          step={1}
          onValueChange={(v) => setPrefs({ fontSize: Math.round(v) })}
        />
      </Section>

      <Section title="Highlights">
        <ControlRow title="Default ink">
          <Picker selectedValue={prefs.ink} onValueChange={(ink) => setPrefs({ ink })}>
            {HIGHLIGHT_INKS.map((c) => (
              <Picker.Item key={c} label={capitalize(c)} value={c} />
            ))}
          </Picker>
        </ControlRow>
        <SectionFooter>
          <NoteText>Long-press a word and drag the handles to select a passage, then pick an ink. The default ink is outlined first.</NoteText>
        </SectionFooter>
      </Section>

      <Section title="Position">
        <Switch label="Resume where I left off" value={prefs.resume} onValueChange={(resume) => setPrefs({ resume })} />
        <SectionFooter>
          <NoteText>Reopen articles at the place you stopped reading. Positions stay on this device.</NoteText>
        </SectionFooter>
      </Section>

      <Section title="Listening">
        {phoneAudioSupported ? (
          speed
        ) : (
          <>
            <InfoRow title="Read-aloud speed" value={`${prefs.ttsRate.toFixed(1)}×`} />
            <Slider
              value={prefs.ttsRate}
              min={TTS_RATE.min}
              max={TTS_RATE.max}
              step={0.1}
              onValueChange={(v) => setPrefs({ ttsRate: Math.round(v * 10) / 10 })}
            />
          </>
        )}
        {voices?.length ? (
          <ControlRow title="Voice">
            <Picker selectedValue={voice} onValueChange={(id) => setPrefs({ ttsVoice: id || null })}>
              <Picker.Item label="System default" value="" />
              {voices.map((v) => (
                <Picker.Item key={v.id} label={v.label} value={v.id} />
              ))}
            </Picker>
          </ControlRow>
        ) : null}
        <SectionFooter>
          <NoteText>More voices can be downloaded in your device’s accessibility settings (Spoken Content / Text-to-speech).</NoteText>
        </SectionFooter>
      </Section>

      {narration ? (
        <Section title="Narrated audio">
          <ControlRow title="Voice for new audio">
            <Picker selectedValue={prefs.narrationVoice} onValueChange={(narrationVoice) => setPrefs({ narrationVoice })}>
              {NARRATION_VOICES.map((v) => (
                <Picker.Item key={v.id} label={`${v.name} · ${v.accent}`} value={v.id} />
              ))}
            </Picker>
          </ControlRow>
          {phoneAudioSupported ? null : speed}
          {allowance?.enabled ? <InfoRow title="Allowance left" value={`about ${words(allowance.available).toLocaleString()} words`} /> : null}
          <SectionFooter>
            <NoteText>Audio is made on KAMI’s server only when you ask for it from an article, and it syncs your place with the web.</NoteText>
          </SectionFooter>
        </Section>
      ) : null}
    </GroupedList>
  );
}
