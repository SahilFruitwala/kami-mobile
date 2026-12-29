import { UpNext } from '@/components/collections/up-next';
import { ThisWeek } from '@/components/home/this-week';
import { serverReady } from '@/lib/server-ready';

/** What sits above the unfiltered inbox and scrolls away with it. */
export function LibraryHeader() {
  return (
    <>
      <UpNext />
      {serverReady ? <ThisWeek /> : null}
    </>
  );
}
