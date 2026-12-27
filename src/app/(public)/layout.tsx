import type { ReactNode } from 'react';

import { PublicSiteShell } from '@/components/navigation/PublicSiteShell';

export default function PublicRouteLayout({
  children,
  topStrip = null,
}: {
  readonly children: ReactNode;
  readonly topStrip?: ReactNode;
}) {
  return <PublicSiteShell topStrip={topStrip}>{children}</PublicSiteShell>;
}
