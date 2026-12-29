import { Alert } from 'react-native';

import { openPrivacy } from '@/lib/site-pages';
import { usePrefs } from '@/lib/prefs';

/**
 * Permission to send article text to AI services (App Review guideline 5.1.2(i)). Until it is given,
 * every request carries `x-kami-ai: off` (api/client.ts) and nothing here calls a model.
 *
 * When a feature starts using another provider, name it here and in the web's privacy policy.
 */
const DISCLOSURE =
  'Summaries, tags and clean-up send an article’s text to OpenRouter, which runs models from companies such as DeepSeek, or to Google. Narrated audio sends it to Deepgram. Your name and email are not included.\n\nWith this on, new articles you save are cleaned up this way automatically. You can turn it off in Settings.';

/** Resolves at once if the user has already agreed; otherwise asks. */
export function askAiConsent(): Promise<boolean> {
  if (usePrefs.getState().prefs.aiConsent) return Promise.resolve(true);
  return new Promise((resolve) => {
    Alert.alert(
      'Allow AI features?',
      DISCLOSURE,
      [
        {
          text: 'Allow',
          onPress: () => {
            usePrefs.getState().setPrefs({ aiConsent: true });
            resolve(true);
          },
        },
        {
          text: 'Privacy policy',
          onPress: () => {
            openPrivacy();
            resolve(false);
          },
        },
        { text: 'Not now', style: 'cancel', onPress: () => resolve(false) },
      ],
      { onDismiss: () => resolve(false) },
    );
  });
}

export const withdrawAiConsent = () => usePrefs.getState().setPrefs({ aiConsent: false });
