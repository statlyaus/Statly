import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import WaiverFAABSystem from '@/components/waivers/WaiverFAABSystem';

vi.mock('@/lib/timezone', () => ({
  formatInTimezone: (value: Date | string) => new Date(value).toISOString(),
  getBrowserTimeZone: () => 'Australia/Melbourne',
}));

describe('WaiverFAABSystem table view', () => {
  it('shows free agents in a draft-style table with league category averages and row claim actions', async () => {
    const user = userEvent.setup();

    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [
            {
              id: 'player-1',
              name: 'Darcy Cameron',
              team: 'COL',
              position: 'RUC',
              ownership: 0,
              statlyZScore: 6.85,
              stats: {
                goals: 0.2,
                tackles: 4.8,
                inside50s: 1.1,
              },
            },
          ],
          rosterDropOptions: [{ id: 'owned-1', name: 'Nick Daicos', team: 'COL', position: 'MID' }],
          selectedCategories: ['goals', 'tackles', 'inside50s'],
        }}
        userClaims={[]}
        budget={{
          currentBalance: 75,
          pendingBids: 0,
          totalBudget: 100,
          userTeamName: 'Statly Testers',
        }}
      />
    );

    // One in the note for wide screens, one beside the heading for phones; CSS shows one of them.
    const helpLinks = screen.getAllByRole('link', { name: 'How waivers work' });
    expect(helpLinks).toHaveLength(2);
    for (const link of helpLinks) expect(link).toHaveAttribute('href', '/help#waivers');

    const table = screen.getByRole('table', { name: 'Available waiver players' });
    expect(within(table).getByRole('columnheader', { name: 'Player' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: /Statly Z/ })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'League stats' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Actions' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Goals' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Tackles' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Inside 50s' })).toBeInTheDocument();
    expect(within(table).getByText('Darcy Cameron')).toBeInTheDocument();
    expect(within(table).getByText('6.85')).toBeInTheDocument();

    await user.click(within(table).getByRole('button', { name: 'Claim Darcy Cameron' }));

    expect(within(table).getByLabelText('FAAB bid')).toBeInTheDocument();
    expect(within(table).getByLabelText('Drop player')).toBeInTheDocument();
    expect(
      within(table).getByRole('button', { name: 'Submit claim for Darcy Cameron' })
    ).toBeInTheDocument();
  });
  it('says a player has no stats instead of giving him a score', () => {
    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [
            {
              id: 'player-2',
              name: 'New Draftee',
              team: 'COL',
              position: 'MID',
              statlyZBreakdown: [],
              statlyZMissingCategories: ['goals'],
            },
          ],
          selectedCategories: ['goals'],
        }}
      />
    );

    const row = screen.getByRole('row', { name: /New Draftee/ });
    expect(within(row).getByText('No stats')).toBeInTheDocument();
    expect(within(row).getByLabelText('Goals: -')).toBeInTheDocument();
    expect(within(row).queryByText('0.00')).not.toBeInTheDocument();
  });
});
