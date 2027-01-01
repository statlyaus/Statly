import { render, screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';

import { PracticeDraftPickLog } from '@/components/draft/practice/PracticeDraftPickLog';
import type { PracticeDraftState } from '@/lib/draft/practiceDraftEngine';

const pick = (pickNumber: number, round: number, teamId: string, rank: number) => ({
  pickNumber,
  round,
  pickInRound: 1,
  teamId,
  isAutoPick: false,
  player: {
    id: `p${pickNumber}`,
    name: `Player ${pickNumber}`,
    club: 'Carlton',
    position: 'MID',
    rank,
  },
});

const state = (picks: unknown[]) =>
  ({
    teams: [
      { id: 'me', name: 'Your Squad', isUser: true },
      { id: 'bot', name: 'Daicos Dynasty', isUser: false },
    ],
    picks,
  }) as unknown as PracticeDraftState;

it('lists the newest pick first under its round, and marks yours', () => {
  render(
    <PracticeDraftPickLog
      draftState={state([pick(1, 1, 'me', 1), pick(2, 1, 'bot', 2), pick(3, 2, 'bot', 3)])}
    />
  );

  expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
    'Round 2',
    'Round 1',
  ]);
  const rows = within(screen.getByRole('region', { name: 'Round 1' })).getAllByRole('listitem');
  expect(rows.map((row) => row.textContent)).toEqual([
    expect.stringContaining('Pick 2Player 2Daicos Dynasty'),
    expect.stringContaining('Pick 1Player 1Your Squad'),
  ]);
  for (const row of rows) {
    expect(row.querySelectorAll('svg[data-illustration]')).toHaveLength(1);
    expect(within(row).getByTitle('Carlton')).toHaveTextContent('CAR');
  }
  expect(rows[0]).not.toHaveClass('ground-sun');
  expect(rows[1]).toHaveClass('ground-sun');
});

it('calls out a player taken well after or well before his rank', () => {
  render(
    <PracticeDraftPickLog
      draftState={state([pick(10, 1, 'bot', 5), pick(11, 1, 'bot', 19), pick(12, 1, 'bot', 12)])}
    />
  );
  const [onRank, reach, steal] = screen.getAllByRole('listitem');
  expect(steal).toHaveTextContent('Steal +5');
  expect(reach).toHaveTextContent('Reach');
  expect(onRank).not.toHaveTextContent(/Steal|Reach/);
});

it('says so before the first pick', () => {
  render(<PracticeDraftPickLog draftState={state([])} />);
  expect(screen.getByText('No picks made yet.')).toBeInTheDocument();
});
