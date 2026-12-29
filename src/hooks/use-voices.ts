import { useQuery } from '@tanstack/react-query';
import * as Speech from 'expo-speech';

import { voiceOptions } from '@/lib/device-voices';

export const voiceKeys = { all: ['tts-voices'] as const };

/** The device language, e.g. "en" from "en-GB". */
function deviceLanguage(): string {
  const locale = Intl.DateTimeFormat().resolvedOptions().locale ?? 'en';
  return locale.split(/[-_]/)[0].toLowerCase();
}

/** Read-aloud voices installed on the device for its language, best first. */
export function useVoices() {
  return useQuery({
    queryKey: voiceKeys.all,
    staleTime: Infinity,
    queryFn: async () => voiceOptions(await Speech.getAvailableVoicesAsync(), deviceLanguage()),
  });
}
