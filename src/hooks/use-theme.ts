import { createContext, useContext } from 'react';
import { useColorScheme } from 'react-native';

import { Colors, type Theme } from '@/constants/theme';

/** Overrides the app theme for a subtree (the reader uses it to follow the paper tone). */
export const ThemeOverride = createContext<Theme | null>(null);

export function useTheme(): Theme {
  const override = useContext(ThemeOverride);
  const scheme = useColorScheme();
  const theme = scheme === 'unspecified' ? 'light' : scheme;

  return override ?? Colors[theme];
}
