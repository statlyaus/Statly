import type { Metadata } from 'next';

import PublicNotFound from '@/app/(public)/not-found';
import { PublicSiteShell } from '@/components/navigation/PublicSiteShell';

export const metadata: Metadata = {
  title: 'Page not found | Statly',
};

// An address no route matches renders here, outside every route group's layout, so the page brings
// the public header and footer itself. No tab is current: a missing page is in no section.
export default function NotFound() {
  return (
    <PublicSiteShell markCurrentPage={false}>
      <PublicNotFound />
    </PublicSiteShell>
  );
}
