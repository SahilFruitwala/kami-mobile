export type VoiceOption = { id: string; label: string };

type DeviceVoice = { identifier: string; name: string; language: string; quality: string };

const MAX_VOICES = 40;

const TIERS = ['', 'Enhanced', 'Premium'] as const;

/**
 * 2 = premium, 1 = enhanced, 0 = the rest. expo-speech reports Apple's premium voices, the best on
 * an iPhone, as "Default", so they are recognised by identifier (com.apple.voice.premium.en-US.Zoe).
 */
function tier({ identifier, quality }: DeviceVoice): 0 | 1 | 2 {
  if (identifier.startsWith('com.apple.voice.premium.')) return 2;
  return quality === 'Enhanced' ? 1 : 0;
}

/** The voices for a language ("en"), best first, ready for a picker. */
export function voiceOptions(voices: readonly DeviceVoice[], lang: string): VoiceOption[] {
  return voices
    // Google's "-network" voices send the text to its servers; this list is for the phone's own.
    .filter((v) => v.language.toLowerCase().startsWith(lang) && !v.identifier.endsWith('-network'))
    .sort((a, b) => tier(b) - tier(a) || a.name.localeCompare(b.name))
    .slice(0, MAX_VOICES)
    .map((v) => ({ id: v.identifier, label: [`${v.name} (${v.language})`, TIERS[tier(v)]].filter(Boolean).join(' · ') }));
}
