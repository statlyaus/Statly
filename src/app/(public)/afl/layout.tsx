import type { ReactElement, ReactNode } from 'react';

import { AflTradesSubNav } from '@/components/aflTradesHome/AflTradesSubNav';

export default function AflTradesLayout({
  children,
}: {
  readonly children: ReactNode;
}): ReactElement {
  return (
    <>
      <AflTradesSubNav />
      {children}
    </>
  );
}
