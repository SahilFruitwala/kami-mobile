import type { PlaceDetail, PlaceResult, ShelfTab } from '@/lib/api/types';
import { httpUrl } from '@/lib/shelves';

/** The shelves for somewhere to go: typed in by hand, or found on Google Maps when the server has a key. */
export type PlaceTab = Extract<ShelfTab, 'place' | 'restaurant'>;

/**
 * Google Maps link to one place (the documented Maps URLs format). The place
 * ID decides what opens; `name` is only the fallback if it has gone stale.
 * Copied from web `src/lib/shelves.ts`; keep in sync.
 */
export function googleMapsPlaceUrl(name: string, placeId: string): string {
  const query = new URLSearchParams({ api: '1', query: name, query_place_id: placeId });
  return `https://www.google.com/maps/search/?${query}`;
}

/**
 * What is kept when a Google result is picked (web `pickPlace`). Google lets apps store only a
 * place's ID, so this takes the user's own search words and never the result's name or address.
 */
export function pickedPlace(query: string, placeId: PlaceResult['placeId']) {
  const title = query.trim();
  return { title, link: googleMapsPlaceUrl(title, placeId), imageUrl: '', metadata: { googlePlaceId: placeId } as Record<string, string> };
}

/**
 * Where "Open in Maps" and "Open reference" go. The Google place is used only while the item still
 * links to it, so clearing or replacing a wrong link is respected; otherwise Maps searches for the address.
 */
export function placeLinks(item: PlaceDetail['item']): { maps: string | null; reference: string | null } {
  const link = httpUrl(item.link);
  const placeId = item.extraMetadata?.googlePlaceId;
  if (link && placeId && new URL(link).searchParams.get('query_place_id') === placeId) {
    return { maps: googleMapsPlaceUrl(item.title, placeId), reference: null };
  }
  const address = item.address?.trim();
  const maps = address
    ? `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: `${item.title}, ${address}` })}`
    : null;
  return { maps, reference: link };
}

/** The italic line under the title: cuisine, price and rating (web `bylineOf`). */
export function placeByline(detail: PlaceDetail): string {
  const { price, rating } = detail.item;
  const cuisine = detail.type === 'restaurant' ? detail.item.cuisine : null;
  return [cuisine, price, rating ? `${rating} out of 5` : null].filter(Boolean).join(' · ');
}

type EditedPlace = { title: string } & Partial<
  Record<'notes' | 'link' | 'imageUrl' | 'address' | 'cuisine' | 'price' | 'rating', string | null>
>;

/** A place as the edit form compares and sends it: trimmed, blank as null. */
export const placeRecord = (r: EditedPlace) => ({
  title: r.title.trim(),
  notes: r.notes?.trim() || null,
  link: r.link?.trim() || null,
  imageUrl: r.imageUrl?.trim() || null,
  address: r.address?.trim() || null,
  cuisine: r.cuisine?.trim() || null,
  price: r.price?.trim() || null,
  rating: r.rating?.trim() || null,
});
