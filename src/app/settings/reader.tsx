import { Picker, Slider, Switch } from '@expo/ui';

import { ControlRow, GroupedList, InfoRow, NoteText, Section, SectionFooter } from '@/components/grouped-list';
import { useVoices } from '@/hooks/use-voices';
import { PAPER_TONES, paperLabel } from '@/constants/theme';
import { FONT_SIZE, READER_FONT_IDS, READER_FONTS, TTS_RATE, usePrefs } from '@/lib/prefs';
import { HighlightSwatches, type HighlightColor } from '@/constants/theme';

const LINE_HEIGHTS = [
  { value: 1.4, label: 'Tight' },
  { value: 1.6, label: 'Normal' },
  { value: 1.8, label: 'Roomy' },
];

/** Reader defaults — the same preferences the in-article `Aa` panel changes. */
export default function ReaderSettingsScreen() {
  const prefs = usePrefs((s) => s.prefs);
  const { setPrefs } = usePrefs.getState();
  const { data: voices } = useVoices();
  // A voice that was uninstalled falls back to the system default.
  const voice = voices?.some((v) => v.id === prefs.ttsVoice) ? prefs.ttsVoice! : '';

  return (
    <GroupedList>
      <Section title="Page">
        <ControlRow title="Paper">
          <Picker selectedValue={prefs.paper} onValueChange={(paper) => setPrefs({ paper })}>
            {PAPER_TONES.map((p) => (
              <Picker.Item key={p} label={paperLabel(p)} value={p} />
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
            {(Object.keys(HighlightSwatches) as HighlightColor[]).map((c) => (
              <Picker.Item key={c} label={c[0].toUpperCase() + c.slice(1)} value={c} />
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
        <InfoRow title="Read-aloud speed" value={`${prefs.ttsRate.toFixed(1)}×`} />
        <Slider
          value={prefs.ttsRate}
          min={TTS_RATE.min}
          max={TTS_RATE.max}
          step={0.1}
          onValueChange={(v) => setPrefs({ ttsRate: Math.round(v * 10) / 10 })}
        />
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
    </GroupedList>
  );
}
