'use client';

import type { ReactElement } from 'react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { cn } from '@/lib/utils';

import { shortRoundLabel } from '../tippingFormat';
import { signedMargin, type PlayableGauntlet } from './gauntletCopy';
import { card, heading, smallText } from './gauntletStyles';
import {
  marginColumn,
  PickClub,
  placeColumn,
  playerColumn,
  PlayerTable,
  type PlayerColumn,
} from './PlayerTable';

const COLUMNS: readonly PlayerColumn[] = [
  placeColumn,
  playerColumn,
  {
    key: 'out',
    header: (
      <>
        <span className="md:hidden">Out</span>
        <span className="max-md:hidden">Went out</span>
      </>
    ),
    // Winners share first place, whether they went out in the last round or not.
    cell: (row) =>
      row.rank === 1 ? 'Won' : row.outRound === null ? 'In' : shortRoundLabel(row.outRound),
  },
  {
    key: 'pick',
    header: 'Last pick',
    cell: (row) =>
      row.pick === null ? (
        '–'
      ) : typeof row.pick === 'string' ? (
        <PickClub row={row} />
      ) : (
        <span className="inline-flex items-center gap-2">
          <ClubSquare club={row.pick.club} />
          <span className="tabular-nums text-muted-foreground max-md:hidden">
            {row.pick.outcome === 'void' ? 'Void' : signedMargin(row.pick)}
          </span>
        </span>
      ),
  },
  marginColumn,
];

export function FinalStandings({ view }: { readonly view: PlayableGauntlet }): ReactElement {
  return (
    <section aria-labelledby="final-standings-heading" className={card}>
      <h2 id="final-standings-heading" className={heading}>
        Final standings
      </h2>
      <p className={cn(smallText, 'mt-1')}>
        Players who went out in the same round are in margin order.
      </p>
      <PlayerTable
        labelledBy="final-standings-heading"
        columns={COLUMNS}
        rows={view.players}
        total={view.playersTotal}
        limit={8}
        keepViewer
      />
    </section>
  );
}
