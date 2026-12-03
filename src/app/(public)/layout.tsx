import type { ReactNode } from 'react';

import { PublicSiteShell } from '@/components/navigation/PublicSiteShell';

export default function PublicRouteLayout({ children }: { readonly children: ReactNode }) {
  return <PublicSiteShell>{children}</PublicSiteShell>;
}
