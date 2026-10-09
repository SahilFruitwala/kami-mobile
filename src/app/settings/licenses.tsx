import * as WebBrowser from 'expo-web-browser';

import { GroupedList, LinkRow, NoteText, Section, SectionFooter } from '@/components/grouped-list';

import pkg from '../../../package.json';

const LIBRARIES = Object.entries(pkg.dependencies as Record<string, string>)
  .map(([name, range]) => ({ name, version: range.replace(/^[~^]/, '') }))
  .sort((a, b) => a.name.localeCompare(b.name));

/** The open-source libraries KAMI is built with; each opens its package page (licence and source). */
export default function LicensesScreen() {
  return (
    <GroupedList>
      <Section title="Built with">
        {LIBRARIES.map((lib) => (
          <LinkRow
            key={lib.name}
            title={lib.name}
            value={lib.version}
            onPress={() => void WebBrowser.openBrowserAsync(`https://www.npmjs.com/package/${lib.name}`)}
          />
        ))}
        <SectionFooter>
          <NoteText>Thank you to everyone who makes these. Tap a library to read its licence.</NoteText>
        </SectionFooter>
      </Section>
    </GroupedList>
  );
}
