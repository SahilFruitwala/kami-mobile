/** Send OS share-sheet launches (expo-sharing opens `<scheme>://expo-sharing`) to the share screen. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (new URL(path).hostname === 'expo-sharing') return '/share';
  } catch {
    // relative paths are ordinary deep links
  }
  return path;
}
