import type { Metadata } from 'next';
import Link from 'next/link';

import { PublicSiteShell } from '@/components/navigation/PublicSiteShell';
import { buttonStyles } from '@/components/ui/controlStyles';

export const metadata: Metadata = {
  title: 'Page not found | Statly',
};

// A missing address renders here, outside every route group's layout, so the page brings the public
// header and footer itself. No tab is current: a missing page is in no section.
export default function NotFound() {
  return (
    <PublicSiteShell markCurrentPage={false}>
      <div className="flex min-h-[60vh] items-center justify-center bg-background p-4 text-foreground">
        <div className="max-w-md text-center">
          <p className="mb-2 font-mono text-sm text-muted-foreground">404</p>
          <h1 className="mb-2 text-2xl font-semibold">Page not found</h1>
          <p className="mb-6 text-muted-foreground">There is no page at this address.</p>
          <Link href="/" className={buttonStyles({ variant: 'primary' })}>
            Go home
          </Link>
        </div>
      </div>
    </PublicSiteShell>
  );
}
