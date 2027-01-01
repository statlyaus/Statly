import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: authenticatedFetchMock,
}));

import { LeagueKeepersPanel } from '@/components/league/LeagueKeepersPanel';

describe('LeagueKeepersPanel', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it('stays hidden for redraft leagues with keeperCount 0', async () => {
    authenticatedFetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          leagueId: 'l1',
          seasonId: 's1',
          keeperCount: 0,
          keeperLockAt: null,
          timeZone: 'Australia/Melbourne',
          draftStarted: false,
          deadlinePassed: false,
          canManage: true,
          viewerMemberId: 'm1',
          viewerIsBloodsucker: false,
          hasPriorSeasonRoster: false,
          teams: [],
        },
      }),
    });

    const { container } = render(<LeagueKeepersPanel leagueId="l1" currentUserId="u1" />);
    await waitFor(() => expect(authenticatedFetchMock).toHaveBeenCalledTimes(1));
    expect(container.firstChild).toBeNull();
  });

  it('says keepers did not load, and loads them on a second try', async () => {
    authenticatedFetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) });
    render(<LeagueKeepersPanel leagueId="l1" currentUserId="u1" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Keepers did not load.');
    authenticatedFetchMock.mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(authenticatedFetchMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('allows a coach to select and save keepers from last season roster', async () => {
    const initialModel = {
      leagueId: 'l1',
      seasonId: 's2',
      keeperCount: 2,
      keeperLockAt: null,
      timeZone: 'Australia/Melbourne',
      draftStarted: false,
      deadlinePassed: false,
      canManage: false,
      viewerMemberId: 'm1',
      viewerIsBloodsucker: false,
      hasPriorSeasonRoster: true,
      teams: [
        {
          memberId: 'm1',
          teamName: 'Alpha',
          isViewer: true,
          eligibleCount: 2,
          keptPlayers: [],
          eligiblePlayers: [
            { playerId: 'p1', name: 'Sam Taylor', position: 'DEF', club: 'GWS' },
            { playerId: 'p2', name: 'Luke Ryan', position: 'DEF', club: 'FRE' },
          ],
        },
      ],
    };

    const savedModel = {
      ...initialModel,
      teams: [
        {
          ...initialModel.teams[0],
          keptPlayers: [
            { playerId: 'p1', name: 'Sam Taylor', position: 'DEF', club: 'GWS', lockedAt: null },
          ],
        },
      ],
    };

    authenticatedFetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: initialModel }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, data: savedModel }) });

    render(<LeagueKeepersPanel leagueId="l1" currentUserId="u1" />);

    const checkbox = await screen.findByLabelText(/Sam Taylor/);
    fireEvent.click(checkbox);
    expect(screen.getByText('1 of 2 selected')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Save keepers' }));

    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/leagues/l1/keepers',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ memberId: 'm1', playerIds: ['p1'] }),
        }),
        'u1'
      );
    });
    expect(await screen.findByText('Saved 1 keeper for Alpha.')).toBeInTheDocument();
  });

  it('lets a commissioner import Year-1 prior rosters via paste, resolve ambiguous surnames, and lock keepers', async () => {
    const emptyYearOneModel = {
      leagueId: 'l1',
      seasonId: 's1',
      keeperCount: 2,
      keeperLockAt: null,
      timeZone: 'Australia/Melbourne',
      draftStarted: false,
      deadlinePassed: false,
      canManage: true,
      viewerMemberId: 'm1',
      viewerIsBloodsucker: false,
      hasPriorSeasonRoster: false,
      unclaimedSlotNames: ['Spoon Collectors'],
      leagueCategories: ['intercepts', 'metresGained', 'goals'],
      teams: [
        { memberId: 'm1', teamName: 'Alpha', isViewer: true, eligibleCount: 0, keptPlayers: [] },
        { memberId: 'm2', teamName: 'Beta', isViewer: false, eligibleCount: 0, keptPlayers: [] },
      ],
    };

    const poolModel = {
      ...emptyYearOneModel,
      playerPool: [
        {
          id: 'p-taylor',
          name: 'Sam Taylor',
          club: 'GWS',
          position: 'DEF',
          active: true,
          categoryZScores: { intercepts: 2.1, goals: -0.9 },
        },
        {
          id: 'p-max-king',
          name: 'Max King',
          club: 'St Kilda',
          position: 'FWD',
          active: true,
          categoryZScores: { goals: 1.8, intercepts: -0.6 },
        },
        {
          id: 'p-ben-king',
          name: 'Ben King',
          club: 'Gold Coast',
          position: 'FWD',
          active: true,
        },
        {
          id: 'p-daicos',
          name: 'Nick Daicos',
          club: 'Collingwood',
          position: 'DEF/MID',
          active: true,
          categoryZScores: { metresGained: 1.9 },
        },
      ],
    };

    const importedModel = {
      ...emptyYearOneModel,
      hasPriorSeasonRoster: true,
      teams: [
        {
          memberId: 'm1',
          teamName: 'Alpha',
          isViewer: true,
          eligibleCount: 2,
          keptPlayers: [
            {
              playerId: 'p-taylor',
              name: 'Sam Taylor',
              position: 'DEF',
              club: 'GWS',
              lockedAt: null,
            },
            {
              playerId: 'p-max-king',
              name: 'Max King',
              position: 'FWD',
              club: 'St Kilda',
              lockedAt: null,
            },
          ],
          eligiblePlayers: [
            { playerId: 'p-taylor', name: 'Sam Taylor', position: 'DEF', club: 'GWS' },
            { playerId: 'p-max-king', name: 'Max King', position: 'FWD', club: 'St Kilda' },
          ],
        },
        {
          memberId: 'm2',
          teamName: 'Beta',
          isViewer: false,
          eligibleCount: 1,
          keptPlayers: [
            {
              playerId: 'p-daicos',
              name: 'Nick Daicos',
              position: 'DEF/MID',
              club: 'Collingwood',
              lockedAt: null,
            },
          ],
          eligiblePlayers: [
            { playerId: 'p-daicos', name: 'Nick Daicos', position: 'DEF/MID', club: 'Collingwood' },
          ],
        },
      ],
    };

    authenticatedFetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: emptyYearOneModel }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: poolModel }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: importedModel }),
      });

    render(<LeagueKeepersPanel leagueId="l1" currentUserId="u1" />);

    const openBtn = await screen.findByRole('button', { name: /Import last season’s rosters/i });
    fireEvent.click(openBtn);

    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/leagues/l1/keepers?includePool=1',
        undefined,
        'u1'
      );
    });

    const pasteBox = await screen.findByLabelText(/Paste rosters or keepers/i);
    fireEvent.change(pasteBox, {
      target: { value: 'Alpha: Sam Taylor, King, Mystery Rookie\nBeta: Nick Daicos' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Match players' }));

    // Matched player rows show standout +Z category badges
    expect(screen.getByText('ITC +2.1')).toBeInTheDocument();
    expect(screen.getByText('MG +1.9')).toBeInTheDocument();

    // Unmatched rows display an explicit warning count above Save imported rosters
    expect(
      screen.getByText('One unmatched row will be skipped when you save.')
    ).toBeInTheDocument();

    // Save stays disabled until ambiguous "King" is resolved
    const saveImportBtn = screen.getByRole('button', { name: 'Save imported rosters' });
    expect(saveImportBtn).toBeDisabled();

    const ambiguitySelect = screen.getByLabelText('Choose player for King');
    fireEvent.change(ambiguitySelect, { target: { value: 'p-max-king' } });

    expect(saveImportBtn).toBeEnabled();

    const lockCheckbox = screen.getByLabelText(
      /Lock these players in as each team’s selected keepers/i
    );
    if (!(lockCheckbox as HTMLInputElement).checked) {
      fireEvent.click(lockCheckbox);
    }

    fireEvent.click(saveImportBtn);

    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/leagues/l1/keepers',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            applyAsKeepers: true,
            rosters: [
              { memberId: 'm1', playerIds: ['p-taylor', 'p-max-king'] },
              { memberId: 'm2', playerIds: ['p-daicos'] },
            ],
          }),
        }),
        'u1'
      );
    });

    expect(await screen.findByText('2/2 kept')).toBeInTheDocument();
  });

  it('recovers cleanly with a visible alert and retry button if loading the player pool fails', async () => {
    const emptyYearOneModel = {
      leagueId: 'l1',
      seasonId: 's1',
      keeperCount: 2,
      keeperLockAt: null,
      timeZone: 'Australia/Melbourne',
      draftStarted: false,
      deadlinePassed: false,
      canManage: true,
      viewerMemberId: 'm1',
      viewerIsBloodsucker: false,
      hasPriorSeasonRoster: false,
      teams: [
        { memberId: 'm1', teamName: 'Alpha', isViewer: true, eligibleCount: 0, keptPlayers: [] },
      ],
    };

    authenticatedFetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: emptyYearOneModel }),
      })
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ success: false, error: 'Pool temporarily unavailable.' }),
      });

    render(<LeagueKeepersPanel leagueId="l1" currentUserId="u1" />);

    const openBtn = await screen.findByRole('button', { name: /Import last season’s rosters/i });
    fireEvent.click(openBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent('Pool temporarily unavailable.');
    expect(
      screen.getByRole('button', { name: /Import last season’s rosters/i })
    ).toBeInTheDocument();
  });

  it('lets a commissioner stage prior-season rosters onto unclaimed Ghost Teams and shows the Unclaimed badge', async () => {
    const initialModel = {
      leagueId: 'l1',
      seasonId: 's1',
      keeperCount: 2,
      keeperLockAt: null,
      timeZone: 'Australia/Melbourne',
      draftStarted: false,
      deadlinePassed: false,
      canManage: true,
      viewerMemberId: 'm1',
      viewerIsBloodsucker: false,
      hasPriorSeasonRoster: false,
      unclaimedSlotNames: ['Spoon Collectors'],
      unclaimedSlots: [
        {
          migrationSlotId: 'slot-1',
          teamName: 'Spoon Collectors',
          eligibleCount: 0,
          eligiblePlayers: [],
        },
      ],
      teams: [
        { memberId: 'm1', teamName: 'Alpha', isViewer: true, eligibleCount: 0, keptPlayers: [] },
      ],
    };

    const poolModel = {
      ...initialModel,
      playerPool: [
        {
          id: 'p-daicos',
          name: 'Nick Daicos',
          club: 'Collingwood',
          position: 'DEF/MID',
          active: true,
        },
      ],
    };

    const stagedModel = {
      ...initialModel,
      hasPriorSeasonRoster: true,
      unclaimedSlots: [
        {
          migrationSlotId: 'slot-1',
          teamName: 'Spoon Collectors',
          eligibleCount: 1,
          eligiblePlayers: [
            { playerId: 'p-daicos', name: 'Nick Daicos', position: 'DEF/MID', club: 'Collingwood' },
          ],
        },
      ],
    };

    authenticatedFetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: initialModel }),
      })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, data: poolModel }) })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: stagedModel }),
      });

    render(<LeagueKeepersPanel leagueId="l1" currentUserId="u1" />);

    fireEvent.click(await screen.findByRole('button', { name: /Import last season’s rosters/i }));
    const pasteBox = await screen.findByLabelText(/Paste rosters or keepers/i);

    expect(screen.getByText('Unclaimed')).toBeInTheDocument();

    fireEvent.change(pasteBox, { target: { value: 'Spoon Collectors: Nick Daicos' } });
    fireEvent.click(screen.getByRole('button', { name: 'Match players' }));

    const saveBtn = screen.getByRole('button', { name: 'Save imported rosters' });
    expect(saveBtn).toBeEnabled();
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/leagues/l1/keepers',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({
            applyAsKeepers: false,
            rosters: [{ migrationSlotId: 'slot-1', playerIds: ['p-daicos'] }],
          }),
        }),
        'u1'
      );
    });

    expect(await screen.findByText('1 staged')).toBeInTheDocument();
    expect(screen.getByText('Unclaimed')).toBeInTheDocument();
  });
});
