'use client';

import type { ReactElement } from 'react';

import type { DraftTradesExplorerProps } from './draftTradesExplorerHelpers';
import { DraftTradesDesktopList } from './DraftTradesDesktopList';
import { DraftTradesDetailRail } from './DraftTradesDetailRail';
import { DraftTradesExplorerHero } from './DraftTradesExplorerHero';
import { DraftTradesMobileList } from './DraftTradesMobileList';
import { useDraftTradesExplorerState } from './useDraftTradesExplorerState';

export function DraftTradesExplorer(props: DraftTradesExplorerProps): ReactElement {
  const explorer = useDraftTradesExplorerState(props);

  return (
    <section className="space-y-6">
      <DraftTradesExplorerHero explorer={explorer} />

      <DraftTradesMobileList explorer={explorer} />

      <div className="hidden gap-6 lg:grid lg:grid-cols-[minmax(0,0.9fr)_minmax(360px,0.72fr)]">
        <DraftTradesDesktopList explorer={explorer} />

        <DraftTradesDetailRail explorer={explorer} />
      </div>
    </section>
  );
}
