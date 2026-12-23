'use client';

import type { ReactElement } from 'react';

import { cn } from '@/lib/utils';

import { roundLabel } from '../tippingFormat';
import type { PlayableGauntlet } from './gauntletCopy';
import { card, heading, smallText } from './gauntletStyles';
import {
  marginColumn,
  PickWithMargin,
  placeColumn,
  playerColumn,
  PlayerTable,
  type PlayerColumn,
} from './PlayerTable';

export function StillIn({
  view,
  showPicks = false,
}: {
  readonly view: PlayableGauntlet;
  /** Adds the pick each player made in the round shown; the side column has no room for it. */
  readonly showPicks?: boolean;
}): ReactElement {
  const pickColumns: PlayerColumn[] =
    showPicks && view.shownRound !== null
      ? [
          {
            key: 'pick',
            header: `${roundLabel(view.shownRound)} pick`,
            cell: (row) => <PickWithMargin row={row} />,
          },
        ]
      : [];
  return (
    <section aria-labelledby="still-in-heading" className={card}>
      <h2 id="still-in-heading" className={heading}>
        Still in
      </h2>
      <p className={cn(smallText, 'mt-1')}>
        Margin adds up the winning margins of a player’s picks. If everyone left goes out in the
        same round, the highest margin wins.
      </p>
      <PlayerTable
        labelledBy="still-in-heading"
        columns={[placeColumn, playerColumn, ...pickColumns, marginColumn]}
        rows={view.players}
        total={view.playersTotal}
        limit={10}
      />
    </section>
  );
}
