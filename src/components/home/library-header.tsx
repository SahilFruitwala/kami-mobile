import { UpNext } from '@/components/collections/up-next';
import { ThisWeek } from '@/components/home/this-week';
import { ContinueListening } from '@/components/player/continue-listening';
import { serverReady } from '@/lib/server-ready';

/** What sits above the unfiltered inbox and scrolls away with it. */
export function LibraryHeader() {
  return (
    <>
      <ContinueListening />
      <UpNext />
      {serverReady ? <ThisWeek /> : null}
    </>
  );
}
