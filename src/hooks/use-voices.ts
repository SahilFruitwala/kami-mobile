import { useQuery } from '@tanstack/react-query';
import * as Speech from 'expo-speech';

export type VoiceOption = { id: string; label: string };

export const voiceKeys = { all: ['tts-voices'] as const };

const MAX_VOICES = 40;

/** The device language, e.g. "en" from "en-GB". */
function deviceLanguage(): string {
  const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? 'en';
  return locale.split(/[-_]/)[0].toLowerCase();
}

/** Read-aloud voices installed on the device for its language, enhanced ones first. */
export function useVoices() {
  return useQuery({
    queryKey: voiceKeys.all,
    staleTime: Infinity,
    queryFn: async (): Promise<VoiceOption[]> => {
      const lang = deviceLanguage();
      const voices = await Speech.getAvailableVoicesAsync();
      return voices
        .filter((v) => v.language.toLowerCase().startsWith(lang))
        .sort(
          (a, b) =>
            Number(b.quality === Speech.VoiceQuality.Enhanced) - Number(a.quality === Speech.VoiceQuality.Enhanced) ||
            a.name.localeCompare(b.name),
        )
        .slice(0, MAX_VOICES)
        .map((v) => ({
          id: v.identifier,
          label: `${v.name} (${v.language})${v.quality === Speech.VoiceQuality.Enhanced ? ' · Enhanced' : ''}`,
        }));
    },
  });
}
