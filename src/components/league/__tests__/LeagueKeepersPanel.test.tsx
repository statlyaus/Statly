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
});
