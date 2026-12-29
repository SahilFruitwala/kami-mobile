import type { CountryWatch, ShelfCard } from '@/lib/api/types';

export type Providers = Record<string, CountryWatch[]>;

/** The country from the device locale ("en-GB" → "GB"), else US. */
export function guessCountry(): string {
  try {
    const region = Intl.DateTimeFormat().resolvedOptions().locale.split('-')[1];
    if (region && region.length === 2) return region.toUpperCase();
  } catch {
    /* fall through */
  }
  return 'US';
}

/** The country's name as the server sent it: Hermes has no `Intl.DisplayNames` to look it up with. */
export function regionName(providers: Providers | undefined, code: string): string {
  for (const list of Object.values(providers ?? {})) {
    const name = list.find((c) => c.code === code)?.name;
    if (name) return name;
  }
  return code;
}

const here = (providers: Providers, tmdbId: number | null | undefined, country: string) =>
  tmdbId == null ? undefined : providers[String(tmdbId)]?.find((c) => c.code === country);

/** Countries any title is available in: the chosen one first, so it is in view, then by name. */
export function watchCountries(providers: Providers | undefined, chosen: string) {
  const names = new Map<string, string>([[chosen, regionName(providers, chosen)]]);
  for (const list of Object.values(providers ?? {})) for (const c of list) if (!names.has(c.code)) names.set(c.code, c.name);
  return [...names]
    .map(([code, name]) => ({ code, name }))
    .sort((a, b) => Number(b.code === chosen) - Number(a.code === chosen) || a.name.localeCompare(b.name));
}

/** Streaming services with how many shelf titles each carries in the country, busiest first. */
export function watchServices(providers: Providers | undefined, country: string, chosen: string | null): [string, number][] {
  const tally = new Map<string, number>();
  for (const list of Object.values(providers ?? {})) {
    for (const p of list.find((x) => x.code === country)?.streaming ?? []) tally.set(p.name, (tally.get(p.name) ?? 0) + 1);
  }
  if (chosen && !tally.has(chosen)) tally.set(chosen, 0);
  return [...tally].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Keeps titles streaming on `service` in `country`. */
export function filterByService(items: ShelfCard[], providers: Providers, country: string, service: string): ShelfCard[] {
  return items.filter((it) => here(providers, it.tmdbId, country)?.streaming.some((p) => p.name === service) ?? false);
}
