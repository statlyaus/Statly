import type { Metadata } from 'next';
import Link from 'next/link';

import { buttonStyles } from '@/components/ui/controlStyles';

export const metadata: Metadata = {
  title: 'Page not found',
};

export default function TippingNotFound() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center p-4">
      <div className="max-w-md text-center">
        <p className="mb-2 font-mono text-sm text-muted-foreground">404</p>
        <h1 className="mb-2 font-display text-2xl font-extrabold text-foreground">
          Page not found
        </h1>
        <p className="mb-6 font-sans text-muted-foreground">
          This tipping page does not exist, or you are not a member of that comp.
        </p>
        <Link href="/tipping/hub" className={buttonStyles({ variant: 'primary' })}>
          Go to tipping hub
        </Link>
      </div>
    </div>
  );
}
