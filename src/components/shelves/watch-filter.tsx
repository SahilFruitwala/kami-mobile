import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Chip, ChipRow, Sheet } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { regionName, watchCountries, watchServices, type Providers } from '@/lib/watch';

type Props = {
  visible: boolean;
  onClose: () => void;
  providers: Providers | undefined;
  loading: boolean;
  country: string;
  service: string | null;
  onCountry: (code: string) => void;
  onService: (name: string | null) => void;
};

/** Pick a country and one streaming service to narrow a shelf to what's watchable there. */
export function WatchFilterSheet({ visible, onClose, providers, loading, country, service, onCountry, onService }: Props) {
  const countries = watchCountries(providers, country);
  const services = watchServices(providers, country, service);
  return (
    <Sheet visible={visible} onClose={onClose} title="Where to watch">
      <View style={{ gap: Spacing.two }}>
        <ThemedText type="smallBold">Country</ThemedText>
        <ChipRow flush>
          {countries.map((c) => (
            <Chip key={c.code} label={c.name} selected={c.code === country} onPress={() => onCountry(c.code)} />
          ))}
        </ChipRow>
        <ThemedText type="smallBold">Streaming on</ThemedText>
        <ChipRow flush>
          <Chip label="Any service" selected={service === null} onPress={() => onService(null)} />
          {services.map(([name, n]) => (
            <Chip key={name} label={`${name} · ${n}`} selected={service === name} onPress={() => onService(service === name ? null : name)} />
          ))}
        </ChipRow>
        <ThemedText type="caption" themeColor="textSecondary">
          {loading ? 'Checking services…' : `Titles on this shelf, in ${regionName(providers, country)}. Availability comes from TMDB.`}
        </ThemedText>
      </View>
    </Sheet>
  );
}
