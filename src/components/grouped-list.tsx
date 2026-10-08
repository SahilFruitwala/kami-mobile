import { Column, FieldGroup, Host, Icon, Row, Spacer, Text } from '@expo/ui';
import type { ReactNode } from 'react';
import { useColorScheme } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

import { groupedListModifiers } from './grouped-list-modifiers';

/**
 * Native grouped list (SwiftUI Form / Compose settings column) on the app's paper background.
 * For short, fixed rows only — it is not virtualised.
 */
export function GroupedList({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const scheme = useColorScheme();
  return (
    <Host style={{ flex: 1, backgroundColor: theme.background }} colorScheme={scheme === 'dark' ? 'dark' : 'light'} seedColor={theme.accent}>
      <FieldGroup style={{ backgroundColor: theme.background }} modifiers={groupedListModifiers(theme.accent)}>
        {children}
      </FieldGroup>
    </Host>
  );
}

/**
 * Use these two directly (not wrapped in another component): FieldGroup only treats its own
 * `Section` / `SectionFooter` elements as sections and footers.
 */
export const Section = FieldGroup.Section;
export const SectionFooter = FieldGroup.SectionFooter;

/** Text for a `SectionFooter`. */
export function NoteText({ children }: { children: string }) {
  const theme = useTheme();
  return <Text textStyle={{ fontSize: 13, color: theme.textSecondary }}>{children}</Text>;
}

/** Title (+ optional secondary line) on the left, optional value and iOS chevron on the right. */
function RowBody({ title, detail, value, chevron, titleColor }: { title: string; detail?: string; value?: string; chevron?: boolean; titleColor?: string }) {
  const theme = useTheme();
  return (
    <>
      <Column alignment="start" spacing={2}>
        <Text textStyle={{ color: titleColor ?? theme.text, fontSize: 17 }}>{title}</Text>
        {detail ? <Text textStyle={{ color: theme.textSecondary, fontSize: 14 }}>{detail}</Text> : null}
      </Column>
      <Spacer flexible />
      {value ? <Text textStyle={{ color: theme.textSecondary, fontSize: 17 }}>{value}</Text> : null}
      {/* Android (Material) rows don't use disclosure chevrons. */}
      {chevron && process.env.EXPO_OS === 'ios' ? <Icon name="chevron.right" size={13} color={theme.textSecondary} /> : null}
    </>
  );
}

/** A tappable row that navigates or opens something. */
export function LinkRow({ title, detail, value, onPress }: { title: string; detail?: string; value?: string; onPress: () => void }) {
  return (
    <Row alignment="center" spacing={8} onPress={onPress}>
      <RowBody title={title} detail={detail} value={value} chevron />
    </Row>
  );
}

/** A tappable row that performs an action in place. `danger` tints it for destructive actions. */
export function ActionRow({ title, detail, danger, onPress }: { title: string; detail?: string; danger?: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Row alignment="center" spacing={8} onPress={onPress}>
      <RowBody title={title} detail={detail} titleColor={danger ? theme.danger : theme.accent} />
    </Row>
  );
}

/** A read-only label / value row, with an optional secondary line. */
export function InfoRow({ title, detail, value }: { title: string; detail?: string; value?: string }) {
  return (
    <Row alignment="center" spacing={8}>
      <RowBody title={title} detail={detail} value={value} />
    </Row>
  );
}

/** A label with a native control (picker, slider…) on the right. */
export function ControlRow({ title, children }: { title: string; children: ReactNode }) {
  const theme = useTheme();
  return (
    <Row alignment="center" spacing={12}>
      <Text textStyle={{ color: theme.text, fontSize: 17 }}>{title}</Text>
      <Spacer flexible />
      {children}
    </Row>
  );
}
