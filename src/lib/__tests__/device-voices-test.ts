import { voiceOptions } from '@/lib/device-voices';

const voice = (identifier: string, name: string, quality = 'Default', language = 'en-US') => ({ identifier, name, quality, language });

test("Apple's premium voices come first, though expo-speech calls them Default", () => {
  const options = voiceOptions(
    [
      voice('com.apple.voice.compact.en-US.Samantha', 'Samantha'),
      voice('com.apple.voice.enhanced.en-US.Evan', 'Evan', 'Enhanced'),
      voice('com.apple.voice.premium.en-US.Zoe', 'Zoe'),
      voice('com.apple.voice.premium.fr-FR.Aude', 'Aude', 'Default', 'fr-FR'),
    ],
    'en',
  );
  expect(options.map((o) => o.label)).toEqual(['Zoe (en-US) · Premium', 'Evan (en-US) · Enhanced', 'Samantha (en-US)']);
});

test('a premium voice is not cut off by a long list of basic ones', () => {
  const basic = Array.from({ length: 60 }, (_, i) => voice(`basic.${i}`, `A${i}`));
  const options = voiceOptions([...basic, voice('com.apple.voice.premium.en-US.Zoe', 'Zoe')], 'en');
  expect(options).toHaveLength(40);
  expect(options[0].id).toBe('com.apple.voice.premium.en-US.Zoe');
});
