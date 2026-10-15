import type { ReactNode } from 'react';

import { serverReady } from '@/lib/server-ready';

import { NeedsAccount, Screen, type IconName } from './ui';

/**
 * Renders `children` only when an account and API address are configured; otherwise explains
 * what's missing. Pass `title` (and the page header's `eyebrow` / `icon`) for tab screens, which
 * draw their own large title.
 */
export function RequireServer({
  what,
  title,
  eyebrow,
  icon,
  children,
}: {
  what: string;
  title?: string;
  eyebrow?: string;
  icon?: IconName;
  children: ReactNode;
}) {
  if (serverReady) return children;
  if (title) {
    return (
      <Screen title={title} eyebrow={eyebrow} icon={icon}>
        <NeedsAccount what={what} />
      </Screen>
    );
  }
  return <NeedsAccount what={what} />;
}
