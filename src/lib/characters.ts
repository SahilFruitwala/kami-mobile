/**
 * Built-in portraits that replace Clerk's generic silhouette.
 * Ported from web `src/lib/characters.ts` and the rules in `src/hooks/use-character.ts` (keep in sync).
 */

export const CHARACTER_IDS = ['kitsune', 'neko', 'tsuru', 'fukuro', 'usagi', 'tanuki', 'koi', 'shiba'] as const;

export type CharacterId = (typeof CHARACTER_IDS)[number];

export type Character = {
  id: CharacterId;
  /** Japanese name shown in the picker. */
  label: string;
  /** Short English gloss. */
  gloss: string;
  /** Bundled portrait, so it shows offline. */
  image: number;
  /** The same portrait on the KAMI server. */
  path: string;
};

export const CHARACTERS: readonly Character[] = [
  { id: 'kitsune', label: 'Kitsune', gloss: 'fox', image: require('../../assets/avatars/kitsune.webp'), path: '/avatars/kitsune.webp' },
  { id: 'neko', label: 'Neko', gloss: 'cat', image: require('../../assets/avatars/neko.webp'), path: '/avatars/neko.webp' },
  { id: 'tsuru', label: 'Tsuru', gloss: 'crane', image: require('../../assets/avatars/tsuru.webp'), path: '/avatars/tsuru.webp' },
  { id: 'fukuro', label: 'Fukuro', gloss: 'owl', image: require('../../assets/avatars/fukuro.webp'), path: '/avatars/fukuro.webp' },
  { id: 'usagi', label: 'Usagi', gloss: 'rabbit', image: require('../../assets/avatars/usagi.webp'), path: '/avatars/usagi.webp' },
  { id: 'tanuki', label: 'Tanuki', gloss: 'raccoon dog', image: require('../../assets/avatars/tanuki.webp'), path: '/avatars/tanuki.webp' },
  { id: 'koi', label: 'Koi', gloss: 'carp', image: require('../../assets/avatars/koi.webp'), path: '/avatars/koi.webp' },
  { id: 'shiba', label: 'Shiba', gloss: 'dog', image: require('../../assets/avatars/shiba.webp'), path: '/avatars/shiba.webp' },
];

const BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));

export const CHARACTER_METADATA_KEY = 'kamiCharacterId';

export function isCharacterId(value: unknown): value is CharacterId {
  return typeof value === 'string' && BY_ID.has(value as CharacterId);
}

export function characterById(id: CharacterId): Character {
  const character = BY_ID.get(id);
  if (!character) throw new Error(`Unknown character: ${id}`);
  return character;
}

/** Stable default so every device of the same account shows the same portrait. */
export function characterForSeed(seed: string): CharacterId {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return CHARACTER_IDS[(hash >>> 0) % CHARACTER_IDS.length];
}

/** A pick kept on this device, tied to the account that made it. */
export type LocalCharacter = { userId: string; id: CharacterId };

type Account = { id: string; hasImage: boolean; unsafeMetadata?: Record<string, unknown> };

/**
 * The portrait to show: an explicit pick (account metadata, then this device) wins; an uploaded
 * photo is left alone (null) until they pick; otherwise a default hashed from the user id.
 */
export function resolveCharacter(user: Account, local: LocalCharacter | null): CharacterId | null {
  const meta = user.unsafeMetadata?.[CHARACTER_METADATA_KEY];
  if (isCharacterId(meta)) return meta;
  // Another account's pick on a shared device must not carry over.
  if (local?.userId === user.id && isCharacterId(local.id)) return local.id;
  return user.hasImage ? null : characterForSeed(user.id);
}

type SaveTarget = {
  updateMetadata: (params: { unsafeMetadata: Record<string, unknown> }) => Promise<unknown>;
  setProfileImage: (params: { file: string }) => Promise<unknown>;
};

/**
 * Save a pick on the Clerk account: the metadata first, then the profile image. `updateMetadata`
 * deep-merges on Clerk's side, so other keys survive even when this device's copy is stale.
 */
export async function saveCharacter(user: SaveTarget, id: CharacterId, loadDataUrl: (path: string) => Promise<string | null>) {
  await user.updateMetadata({ unsafeMetadata: { [CHARACTER_METADATA_KEY]: id } });
  const file = await loadDataUrl(characterById(id).path);
  if (!file) throw new Error('avatar fetch failed');
  await user.setProfileImage({ file });
}
