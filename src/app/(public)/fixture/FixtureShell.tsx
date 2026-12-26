import type { ReactElement, ReactNode } from 'react';

import { FixtureTabs } from '@/components/aflFixture/FixtureTabs';
import { EmptyState } from '@/components/ui/EmptyState';

/** The frame every AFL fixture page shares: its tabs, then the page. */
export function FixtureShell({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <div className="ground-white bg-background text-foreground">
      <div className="mx-auto max-w-6xl space-y-6 px-4 pb-12 pt-2 sm:px-6 lg:px-10 lg:pb-16 lg:pt-4">
        <FixtureTabs />
        {children}
      </div>
    </div>
  );
}

export function FixtureUnavailable({ what }: { readonly what: string }): ReactElement {
  return (
    <FixtureShell>
      <EmptyState
        title={`${what} unavailable`}
        headingLevel={1}
        message={`The ${what.toLowerCase()} did not load. Refresh the page in a minute.`}
      />
    </FixtureShell>
  );
}
