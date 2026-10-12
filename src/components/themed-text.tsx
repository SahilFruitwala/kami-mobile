import { StyleSheet, Text, type TextProps } from 'react-native';

import { ThemeColor, Type } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  /**
   * Gloss type scale: `display` is the huge serif page title, `title` / `heading` / `serif` are
   * Newsreader, everything else is Inter. `label` is the small-caps meta line (web `.kami-label`).
   */
  type?: 'default' | 'display' | 'title' | 'heading' | 'small' | 'smallBold' | 'caption' | 'serif' | 'label';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();
  return <Text style={[{ color: theme[themeColor ?? 'text'] }, styles[type], style]} {...rest} />;
}

const styles = StyleSheet.create({
  default: { fontFamily: Type.sans, fontSize: 16, lineHeight: 24 },
  display: { fontFamily: Type.display, fontSize: 48, lineHeight: 50, letterSpacing: -1.1 },
  title: { fontFamily: Type.display, fontSize: 32, lineHeight: 36, letterSpacing: -0.6 },
  heading: { fontFamily: Type.displayMedium, fontSize: 21, lineHeight: 26, letterSpacing: -0.2 },
  serif: { fontFamily: Type.displayMedium, fontSize: 18, lineHeight: 23 },
  small: { fontFamily: Type.sans, fontSize: 14, lineHeight: 20 },
  smallBold: { fontFamily: Type.sansMedium, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: Type.sans, fontSize: 12.5, lineHeight: 17 },
  label: { fontFamily: Type.sansSemiBold, fontSize: 11, lineHeight: 14, letterSpacing: 1.3, textTransform: 'uppercase' },
});
