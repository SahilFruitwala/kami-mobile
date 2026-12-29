/** Routes where the mini player never shows: modals and the pages before the app. Keep in sync with `src/app/_layout.tsx`. */
const HIDDEN = new Set([
  'onboarding',
  'sign-in',
  'add',
  'save',
  'share',
  'shelves/add',
  'collections/add',
  'settings/delete-library',
  'settings/delete-account',
]);

type Where = {
  /** `useSegments()`: the route's file path. */
  segments: readonly string[];
  /** The article open in the reader, when the route is the reader. */
  openId: string | undefined;
  /** The article in the player. */
  playingId: string | null;
  /** The reader whose focus mode has put its controls away. */
  focusedId: string | null;
};

/** Where the mini player goes on the current screen: above the tab bar, at the bottom of a pushed screen, or nowhere. */
export function miniPlayerPlace({ segments, openId, playingId, focusedId }: Where): 'tabs' | 'pushed' | null {
  if (!playingId || !segments.length || HIDDEN.has(segments.join('/'))) return null;
  if (segments[0] === '(tabs)') return 'tabs';
  // The reader of the article being played has the full player.
  if (segments[0] === 'article' && (openId === playingId || openId === focusedId)) return null;
  return 'pushed';
}
