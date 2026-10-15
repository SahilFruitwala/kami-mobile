import type { ReactNode } from 'react';

import { serverReady } from '@/lib/server-ready';

import { NeedsAccount, Screen } from './ui';

/**
 * Renders `children` only when an account and API address are configured; otherwise explains
 * what's missing. Pass `title` for tab screens, which draw their own large title.
 */
export function RequireServer({ what, title, children }: { what: string; title?: string; children: ReactNode }) {
  if (serverReady) return children;
  if (title) {
    return (
      <Screen title={title}>
        <NeedsAccount what={what} />
      </Screen>
    );
  }
  return <NeedsAccount what={what} />;
}
