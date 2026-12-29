import { Image } from 'expo-image';

import { useCharacter } from '@/hooks/use-character';

/** The signed-in user's portrait: their character, or the photo they uploaded. Decorative; label its parent. */
export function CharacterAvatar({ size = 44 }: { size?: number }) {
  const { source } = useCharacter();
  return <Image source={source} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" accessible={false} />;
}
