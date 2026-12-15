import type { ReactElement, ReactNode } from 'react';

import { TippingNav } from '@/components/tipping/TippingNav';

/** The tipping space inside the app: its own tabs above every tipping page. */
export default function TippingLayout({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <>
      <TippingNav />
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</div>
    </>
  );
}
