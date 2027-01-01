import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';

import type { PlayerGridSortKey } from '@/components/draft/PlayerGridControls';
import type { DraftPlayer } from '@/types/draft';

import { ResearchPhoneList } from './ResearchPhoneList';

const player = (id: string, name: string, overrides: Partial<DraftPlayer>): DraftPlayer => ({
  id,
  name,
  club: 'Collingwood',
  position: 'MID',
  isAvailable: true,
  gamesPlayed: 20,
  statsSeason: 2026,
  stats: { goals: 1 },
  seasonTotals: { goals: 20 },
  statlyZScore: 0,
  statlyZBreakdown: [],
  statlyZMissingCategories: [],
  ...overrides,
});
const pool = [
  player('mid', 'Nick Daicos', { statlyZScore: 4.2, byeRounds: [13], adp: 2 }),
  player('ruc', 'Max Gawn', {
    position: 'RUC',
    statlyZScore: 3.5,
    byeRounds: [14],
    adp: 15.5,
    timeOnGroundPct: 85.2,
    injuryStatus: 'injured',
    injuryDetail: 'Hamstring',
    injuryReturn: '2-3 weeks',
  }),
  player('mid2', 'Solid Midfielder', { statlyZScore: 2.6, byeRounds: [14] }),
  player('ruc2', 'Backup Ruck', { position: 'RUC', statlyZScore: -0.7, byeRounds: [15] }),
];

function Harness({
  onToggleQueue,
  picking = false,
}: {
  onToggleQueue: (player: DraftPlayer) => void;
  picking?: boolean;
}) {
  const [sortBy, setSortBy] = useState<PlayerGridSortKey>('statlyZ');
  return (
    <ResearchPhoneList
      players={pool}
      totalPlayers={pool.length}
      selectedCategories={['goals']}
      vorpConfig={{ teamCount: 1, positionLimits: { DEF: 1, MID: 1, RUC: 1, FWD: 1 } }}
      selection={{
        canMakePick: picking,
        hasSpot: (candidate) => candidate.position !== 'RUC',
        queuedPlayerIds: [],
        watchedPlayerIds: [],
        isLoading: false,
      }}
      filters={{
        searchQuery: '',
        onSearchChange: () => {},
        positionFilter: 'ALL',
        onPositionFilterChange: () => {},
        availablePositions: ['ALL', 'MID', 'RUC'],
        sortBy,
        onSortChange: setSortBy,
      }}
      actions={{ onPlayerSelect: () => {}, onToggleQueue, onToggleWatchlist: () => {} }}
      inspectedPlayerId={null}
      onInspectedPlayerIdChange={() => {}}
      comparedPlayerIds={[]}
      onComparedPlayerIdsChange={() => {}}
      isYourTurn={picking}
    />
  );
}

it('shows and sorts by the draft research a phone shares with the player grid', () => {
  const onToggleQueue = vi.fn();
  render(<Harness onToggleQueue={onToggleQueue} />);
  const rows = () => within(screen.getByRole('list', { name: 'Players' })).getAllByRole('listitem');
  const gawn = rows()[1];

  expect(gawn).toHaveTextContent('Max Gawn');
  expect(within(gawn).getByText('Bye R14')).toBeVisible();
  expect(within(gawn).getByText('Injured: Hamstring (2-3 weeks)')).toBeVisible();
  expect(within(gawn).getByText('+4.20')).toHaveAttribute('data-label', 'VORP');
  expect(within(gawn).getByText('85%')).toHaveAttribute('data-label', 'TOG');
  expect(within(gawn).getByText('15.5 (+14.5)')).toHaveAttribute('data-label', 'ADP');

  fireEvent.click(screen.getByRole('button', { name: /filters/i }));
  fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'vorp' } });
  expect(rows()[0]).toHaveTextContent('Max Gawn');

  fireEvent.change(screen.getByLabelText('Bye round'), { target: { value: 'AVOID_R13' } });
  expect(screen.queryByText('Nick Daicos')).not.toBeInTheDocument();
  expect(rows()).toHaveLength(3);

  // The queue gets the player as it was loaded, without the research numbers.
  fireEvent.click(screen.getByRole('button', { name: 'Queue Max Gawn' }));
  expect(onToggleQueue).toHaveBeenCalledWith(pool[1]);
});

it('does not offer a player who fits no open spot on your team', () => {
  render(<Harness onToggleQueue={() => {}} picking />);
  expect(screen.getByRole('button', { name: 'No spot for Max Gawn' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Draft Nick Daicos' })).toBeEnabled();
});
