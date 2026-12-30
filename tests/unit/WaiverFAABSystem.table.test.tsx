import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import WaiverFAABSystem from '@/components/waivers/WaiverFAABSystem';

vi.mock('@/lib/timezone', () => ({
  formatInTimezone: (value: Date | string) => new Date(value).toISOString(),
  getBrowserTimeZone: () => 'Australia/Melbourne',
}));

describe('WaiverFAABSystem table view', () => {
  it('opens on the position a My Team link asks for, and on every position for one it does not know', () => {
    const onSearchPlayers = vi.fn();
    const pool = (initialPosition: string) => ({
      availablePlayers: [
        { id: 'ruc', name: 'Darcy Cameron', team: 'COL', position: 'RUC' },
        { id: 'mid', name: 'Nick Daicos', team: 'COL', position: 'MID/DEF' },
      ],
      initialPosition,
      onSearchPlayers,
    });
    const { unmount } = render(<WaiverFAABSystem playerPool={pool('MID')} userClaims={[]} />);
    expect(screen.getByRole('combobox', { name: /position/i })).toHaveValue('MID');
    expect(screen.getByText('Nick Daicos')).toBeInTheDocument();
    expect(screen.queryByText('Darcy Cameron')).not.toBeInTheDocument();
    expect(onSearchPlayers).toHaveBeenLastCalledWith(
      expect.stringContaining('playersPosition=MID')
    );
    unmount();

    render(<WaiverFAABSystem playerPool={pool('goalie')} userClaims={[]} />);
    expect(screen.getByRole('combobox', { name: /position/i })).toHaveValue('ALL');
  });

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

  it('sorts by GP and league categories with single active aria-sort, honouring LOW_WINS', async () => {
    const user = userEvent.setup();
    const onSearchPlayers = vi.fn();

    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [
            {
              id: 'goal-kicker',
              name: 'Goal Kicker',
              team: 'GEE',
              position: 'FWD',
              gamesPlayed: 6,
              statlyZScore: 3.1,
              stats: { goals: 2.6, tackles: 2.1, turnovers: 4.5 },
              statlyZBreakdown: [
                { category: 'goals', value: 2.6, zScore: 2.4 },
                { category: 'tackles', value: 2.1, zScore: -0.8 },
                { category: 'turnovers', value: 4.5, zScore: -1.5 },
              ],
            },
            {
              id: 'tackler',
              name: 'Inside Tackler',
              team: 'SYD',
              position: 'MID',
              gamesPlayed: 14,
              statlyZScore: 2.2,
              stats: { goals: 0.4, tackles: 7.4, turnovers: 1.6 },
              statlyZBreakdown: [
                { category: 'goals', value: 0.4, zScore: -0.5 },
                { category: 'tackles', value: 7.4, zScore: 2.1 },
                { category: 'turnovers', value: 1.6, zScore: 1.6 },
              ],
            },
          ],
          selectedCategories: ['goals', 'tackles', 'turnovers'],
          categoryDirections: { goals: 'HIGH_WINS', tackles: 'HIGH_WINS', turnovers: 'LOW_WINS' },
          onSearchPlayers,
        }}
      />
    );

    const table = screen.getByRole('table', { name: 'Available waiver players' });
    const bodyNames = () =>
      within(table)
        .getAllByRole('row')
        .slice(2)
        .map((r) => within(r).getByRole('link').textContent);

    // Default Statly Z order: Goal Kicker (3.10) ahead of Inside Tackler (2.20).
    expect(bodyNames()).toEqual(['Goal Kicker', 'Inside Tackler']);
    expect(within(table).getByRole('columnheader', { name: /Statly Z/ })).toHaveAttribute(
      'aria-sort',
      'descending'
    );
    expect(within(table).getByRole('columnheader', { name: 'Tackles' })).not.toHaveAttribute(
      'aria-sort'
    );

    // Click Tackles header -> Inside Tackler first, only Tackles carries aria-sort.
    await user.click(within(table).getByRole('button', { name: 'Tackles' }));
    expect(bodyNames()).toEqual(['Inside Tackler', 'Goal Kicker']);
    expect(within(table).getByRole('columnheader', { name: 'Tackles' })).toHaveAttribute(
      'aria-sort',
      'descending'
    );
    expect(within(table).getByRole('columnheader', { name: /Statly Z/ })).not.toHaveAttribute(
      'aria-sort'
    );
    expect(onSearchPlayers).toHaveBeenLastCalledWith('playersSort=category%3Atackles');

    // Second click reverses Tackles to ascending -> Goal Kicker first.
    await user.click(within(table).getByRole('button', { name: 'Tackles' }));
    expect(bodyNames()).toEqual(['Goal Kicker', 'Inside Tackler']);
    expect(within(table).getByRole('columnheader', { name: 'Tackles' })).toHaveAttribute(
      'aria-sort',
      'ascending'
    );
    expect(onSearchPlayers).toHaveBeenLastCalledWith(
      'playersSort=category%3Atackles&playersSortDir=asc'
    );

    // LOW_WINS Turnovers puts cleaner user (1.6 TO, +1.6 Z) first.
    await user.click(within(table).getByRole('button', { name: 'Turnovers, lower wins' }));
    expect(bodyNames()).toEqual(['Inside Tackler', 'Goal Kicker']);

    // GP sort puts 14 GP ahead of 6 GP.
    await user.click(within(table).getByRole('button', { name: 'Games played' }));
    expect(bodyNames()).toEqual(['Inside Tackler', 'Goal Kicker']);
  });

  it('filters by availability, DPP, minimum games, and 1-click weak-category Fit Z', async () => {
    const user = userEvent.setup();
    const onSearchPlayers = vi.fn();

    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [
            {
              id: 'generalist',
              name: 'Held Generalist',
              team: 'CAR',
              position: 'MID',
              waiverOnly: true,
              gamesPlayed: 12,
              rosteredPct: 68,
              statlyZScore: 3.4,
              stats: { goals: 1.8, hitouts: 0, tackles: 3.2 },
              statlyZBreakdown: [
                { category: 'goals', value: 1.8, zScore: 2.8 },
                { category: 'hitouts', value: 0, zScore: -0.4 },
                { category: 'tackles', value: 3.2, zScore: 1.0 },
              ],
            },
            {
              id: 'ruck-dpp',
              name: 'Free Ruck Forward',
              team: 'MEL',
              position: 'RUC/FWD',
              waiverOnly: false,
              gamesPlayed: 8,
              rosteredPct: 24,
              injuryStatus: 'questionable',
              injuryDetail: 'Ankle',
              statlyZScore: 1.9,
              stats: { goals: 0.7, hitouts: 26.5, tackles: 5.8 },
              statlyZBreakdown: [
                { category: 'goals', value: 0.7, zScore: -0.6 },
                { category: 'hitouts', value: 26.5, zScore: 1.4 },
                { category: 'tackles', value: 5.8, zScore: 1.1 },
              ],
            },
            {
              id: 'cameo',
              name: 'One Game Cameo',
              team: 'ESS',
              position: 'DEF/MID',
              waiverOnly: false,
              gamesPlayed: 1,
              rosteredPct: 3,
              statlyZScore: 0.4,
              stats: { goals: 0.0, hitouts: 0, tackles: 4.0 },
              statlyZBreakdown: [
                { category: 'goals', value: 0, zScore: -0.5 },
                { category: 'hitouts', value: 0, zScore: -0.4 },
                { category: 'tackles', value: 4.0, zScore: 1.3 },
              ],
            },
          ],
          selectedCategories: ['goals', 'hitouts', 'tackles'],
          teamCategoryProfile: {
            roundsPlayed: 4,
            teamCount: 10,
            weakCategories: ['hitouts', 'tackles'],
            categories: [
              {
                key: 'goals',
                label: 'Goals',
                average: 15,
                leagueAverage: 11,
                rank: 2,
                lowWins: false,
              },
              {
                key: 'hitouts',
                label: 'Hitouts',
                average: 18,
                leagueAverage: 36,
                rank: 10,
                lowWins: false,
              },
              {
                key: 'tackles',
                label: 'Tackles',
                average: 44,
                leagueAverage: 56,
                rank: 9,
                lowWins: false,
              },
            ],
          },
          onSearchPlayers,
        }}
        actions={{ onSubmitClaim: vi.fn(), onAddFreeAgent: vi.fn() }}
      />
    );

    const table = screen.getByRole('table', { name: 'Available waiver players' });
    // Collapsed CTA says Add for waiverOnly === false and Claim for waiverOnly === true.
    expect(within(table).getByRole('button', { name: 'Claim Held Generalist' })).toHaveTextContent(
      'Claim'
    );
    expect(within(table).getByRole('button', { name: 'Add Free Ruck Forward' })).toHaveTextContent(
      'Add'
    );
    // Rostered % is shown, and no row exceeds 3 badges.
    expect(within(table).getByText('68% rostered')).toBeInTheDocument();
    expect(within(table).getByText('24% rostered')).toBeInTheDocument();
    for (const row of within(table).getAllByRole('row').slice(2)) {
      expect(row.querySelectorAll('.tape').length).toBeLessThanOrEqual(3);
    }

    // Voice control matches what is on screen, so a chip's spoken name holds its short text too.
    const focusChips = within(screen.getByRole('group', { name: 'Category focus' }));
    for (const name of ['HO, Hitouts', 'T, Tackles']) {
      expect(focusChips.getByRole('button', { name })).toHaveTextContent(name.split(',')[0]);
    }

    // 1-click "Target my weak categories" focuses hitouts + tackles and ranks Free Ruck Forward (+2.50 Fit Z) first!
    const weakToggle = screen.getByRole('button', { name: /Target my weak categories/i });
    await user.click(weakToggle);
    expect(weakToggle).toHaveAttribute('aria-pressed', 'true');
    // Ink chip, never a second sun fill.
    expect(weakToggle.className).not.toContain('bg-warning');
    const namesAfterWeakFit = within(table)
      .getAllByRole('row')
      .slice(2)
      .map((r) => within(r).getByRole('link').textContent);
    expect(namesAfterWeakFit[0]).toBe('Free Ruck Forward');
    expect(within(table).getByText('2.50')).toBeInTheDocument();

    // Filter to Free agents + DPP + 3+ minimum games -> leaves only Free Ruck Forward.
    await user.selectOptions(screen.getByLabelText('Availability'), 'FREE_AGENT');
    await user.selectOptions(screen.getByLabelText('Position'), 'DPP');
    await user.selectOptions(screen.getByLabelText('Minimum games'), '3');
    const filteredRows = within(table).getAllByRole('row').slice(2);
    expect(filteredRows).toHaveLength(1);
    expect(within(filteredRows[0]).getByText('Free Ruck Forward')).toBeInTheDocument();
  });

  it('formats Drop player options with POS, CLB and Z, and previews Add vs Drop category deltas without green/red or em dashes', async () => {
    const user = userEvent.setup();

    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [
            {
              id: 'add-1',
              name: 'Tom Green',
              team: 'GWS',
              position: 'MID',
              waiverOnly: false,
              statlyZScore: 3.25,
              stats: { goals: 0.6, tackles: 6.4, turnovers: 2.1 },
            },
          ],
          rosterDropOptions: [
            {
              id: 'drop-1',
              name: 'Bench Forward',
              team: 'STK',
              position: 'FWD',
              statlyZScore: -0.8,
              stats: { goals: 1.5, tackles: 2.4, turnovers: 3.6 },
            },
          ],
          selectedCategories: ['goals', 'tackles', 'turnovers'],
          categoryDirections: { goals: 'HIGH_WINS', tackles: 'HIGH_WINS', turnovers: 'LOW_WINS' },
        }}
        budget={{ currentBalance: 50, totalBudget: 100 }}
        actions={{ onSubmitClaim: vi.fn(), onAddFreeAgent: vi.fn() }}
      />
    );

    const table = screen.getByRole('table', { name: 'Available waiver players' });
    await user.click(within(table).getByRole('button', { name: 'Add Tom Green' }));

    const dropSelect = within(table).getByLabelText('Drop player');
    expect(
      within(dropSelect).getByRole('option', { name: 'Bench Forward (FWD · STK · -0.80 Z)' })
    ).toBeInTheDocument();

    await user.selectOptions(dropSelect, 'drop-1');

    const deltaRegion = within(table).getByRole('region', { name: /Net per-game change/i });
    expect(deltaRegion).toHaveTextContent(/G.*-0\.9.*Down/);
    expect(deltaRegion).toHaveTextContent(/T.*\+4\.0.*Up/);
    // Turnovers is LOW_WINS: 2.1 vs 3.6 is -1.5 per game, which is Up (better).
    expect(deltaRegion).toHaveTextContent(/TO.*-1\.5.*Up/);
    expect(deltaRegion.textContent).not.toContain('—');
    expect(deltaRegion.innerHTML).not.toMatch(/text-success|text-destructive|green|red/);
  });

  it('marks the Z column as sorted only when the rows are in the order it shows', async () => {
    const user = userEvent.setup();
    const player = (id: string, statlyZScore: number, tacklesZ: number) => ({
      id,
      name: id,
      team: 'GEE',
      position: 'MID',
      statlyZScore,
      stats: { goals: 1, tackles: 3 },
      statlyZBreakdown: [
        { category: 'goals' as const, value: 1, zScore: statlyZScore - tacklesZ },
        { category: 'tackles' as const, value: 3, zScore: tacklesZ },
      ],
    });
    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [player('Goal Kicker', 3, -1), player('Tackler', 2, 2)],
          selectedCategories: ['goals', 'tackles'],
        }}
      />
    );
    const sortMenu = screen.getByLabelText('Sort by');
    const zHeader = () => screen.getByRole('columnheader', { name: /Statly Z/ });

    // Fit Z needs a focused category; without one it is Statly Z under another name.
    expect(within(sortMenu).queryByRole('option', { name: 'Sort by Fit Z' })).toBeNull();
    expect(zHeader()).toHaveAttribute('aria-sort', 'descending');

    await user.click(screen.getByRole('button', { name: 'T, Tackles' }));
    expect(sortMenu).toHaveDisplayValue('Sort by Fit Z');
    expect(zHeader()).toHaveAttribute('aria-sort', 'descending');

    // The column still shows Fit Z, but the rows are in Statly Z order.
    await user.selectOptions(sortMenu, 'Sort by Statly Z');
    expect(within(screen.getAllByRole('row')[2]).getByText('-1.00')).toBeInTheDocument();
    expect(zHeader()).not.toHaveAttribute('aria-sort');
    expect(zHeader()).not.toHaveTextContent('▼');
  });
});
