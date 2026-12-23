'use client';

import type { ReactElement } from 'react';

import { cn } from '@/lib/utils';

import { roundLabel } from '../tippingFormat';
import type { PlayableGauntlet } from './gauntletCopy';
import { card, heading, smallText } from './gauntletStyles';
import {
  marginColumn,
  PickClub,
  PickResult,
  playerColumn,
  PlayerTable,
  type PlayerColumn,
} from './PlayerTable';

const COLUMNS: readonly PlayerColumn[] = [
  playerColumn,
  { key: 'pick', header: 'Pick', cell: (row) => <PickClub row={row} /> },
  {
    key: 'result',
    header: 'Result',
    className: 'whitespace-nowrap',
    cell: (row) => <PickResult row={row} />,
  },
  marginColumn,
];

/** Everyone's pick while a round is under way, then who has gone out in it. */
export function RoundPicks({ view }: { readonly view: PlayableGauntlet }): ReactElement {
  return (
    <section aria-labelledby="round-picks-heading" className={card}>
      <h2 id="round-picks-heading" className={heading}>
        {roundLabel(view.shownRound ?? view.round)} picks
      </h2>
      <p className={cn(smallText, 'mt-1')}>A pick shows once its match starts.</p>
      {view.players.length > 0 ? (
        <PlayerTable
          labelledBy="round-picks-heading"
          columns={COLUMNS}
          rows={view.players}
          total={view.playersTotal}
          limit={12}
        />
      ) : null}
      {view.outThisRound.length > 0 ? (
        <>
          <h3 id="out-this-round-heading" className="mt-8 font-display text-base font-extrabold">
            Out this round
          </h3>
          <PlayerTable
            labelledBy="out-this-round-heading"
            columns={COLUMNS}
            rows={view.outThisRound}
            total={view.outThisRoundTotal}
            limit={12}
          />
        </>
      ) : null}
    </section>
  );
}
