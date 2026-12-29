import { Alert, type AlertButton } from 'react-native';

import { askAiConsent, withdrawAiConsent } from '../ai-consent';
import { usePrefs } from '../prefs';

const mockOpen = jest.fn(async (_url: string) => ({ type: 'opened' }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (url: string) => mockOpen(url) }));
jest.mock('../storage', () => ({ storage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined } }));

const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
const consent = () => usePrefs.getState().prefs.aiConsent;

/** Ask, then press the button with this label. */
async function answer(label: string) {
  const asked = askAiConsent();
  const buttons = alert.mock.calls.at(-1)?.[2] as AlertButton[];
  buttons.find((b) => b.text === label)?.onPress?.();
  return asked;
}

beforeEach(() => {
  jest.clearAllMocks();
  withdrawAiConsent();
});

describe('askAiConsent', () => {
  it('names every service that would get the text', () => {
    void askAiConsent();
    for (const name of ['OpenRouter', 'DeepSeek', 'Google', 'Deepgram']) expect(alert.mock.calls[0][1]).toContain(name);
  });

  it('starts off, and only Allow turns it on', async () => {
    expect(consent()).toBe(false);
    expect(await answer('Not now')).toBe(false);
    expect(consent()).toBe(false);
    expect(await answer('Allow')).toBe(true);
    expect(consent()).toBe(true);
  });

  it('reading the policy is not agreeing', async () => {
    expect(await answer('Privacy policy')).toBe(false);
    expect(mockOpen).toHaveBeenCalledWith('https://kami.test/privacy');
    expect(consent()).toBe(false);
  });

  it('asks once, until it is withdrawn', async () => {
    await answer('Allow');
    alert.mockClear();
    expect(await askAiConsent()).toBe(true);
    expect(alert).not.toHaveBeenCalled();
    withdrawAiConsent();
    void askAiConsent();
    expect(alert).toHaveBeenCalledTimes(1);
  });
});
