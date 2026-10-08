import { scrollContentBackground, tint } from '@expo/ui/swift-ui/modifiers';

/** Let the app background show through SwiftUI's Form instead of the system grey, and tint controls with the accent. */
export const groupedListModifiers = (accent: string) => [scrollContentBackground('hidden'), tint(accent)];
