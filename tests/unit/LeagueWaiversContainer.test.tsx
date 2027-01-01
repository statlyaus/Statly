import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import LeagueWaiversContainer from '@/components/waivers/LeagueWaiversContainer';

const waiverSystemSpy = vi.hoisted(() => vi.fn());
const authState = vi.hoisted(() => ({
  user: { uid: 'statly-dev-tester' } as { uid: string } | null,
  loading: false,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => authState,
}));

vi.mock('@/components/waivers/WaiverFAABSystem', () => ({
  default: function MockWaiverSystem(props: {
    playerPool?: {
      availablePlayers?: Array<{ id: string; name: string }>;
      rosterDropOptions?: Array<{ id: string; name: string }>;
      selectedCategories?: string[];
      hasMorePlayers?: boolean;
    };
    userClaims?: Array<{ id: string; playerName: string }>;
    budget?: {
      currentBalance?: number;
      balanceStatus?: 'loading' | 'loaded' | 'failed';
    };
    actions?: {
      onSubmitClaim?: (claim: {
        playerId: string;
        bidAmount: number;
      }) => Promise<{ ok: boolean; error?: string; claim?: { playerName: string } }>;
      onAddFreeAgent?: (player: {
        playerId: string;
        playerName: string;
      }) => Promise<{ ok: boolean; error?: string }>;
    };
  }) {
    waiverSystemSpy(props);
    const [result, setResult] = React.useState('');

    return (
      <section aria-label="Waiver system">
        <span>{props.playerPool?.availablePlayers?.length ?? 0} players</span>
        <button
          type="button"
          onClick={async () => {
            const outcome = await props.actions?.onSubmitClaim?.({
              playerId: 'player-1',
              bidAmount: 1,
            });
            setResult(
              outcome?.ok ? `stored ${outcome.claim?.playerName}` : `error ${outcome?.error}`
            );
          }}
        >
          Submit claim
        </button>
        <button
          type="button"
          onClick={async () => {
            const outcome = await props.actions?.onAddFreeAgent?.({
              playerId: 'player-1',
              playerName: 'Darcy Cameron',
            });
            setResult(outcome?.ok ? 'added' : `error ${outcome?.error}`);
          }}
        >
          Add free agent
        </button>
        <output>{result}</output>
      </section>
    );
  },
}));

describe('LeagueWaiversContainer', () => {
  afterEach(() => {
    waiverSystemSpy.mockClear();
    authState.user = { uid: 'statly-dev-tester' };
    authState.loading = false;
    vi.restoreAllMocks();
  });

  it('loads waiver tab data through the league waiver API when embedded without bootstrap props', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        claims: [
          {
            id: 'claim-1',
            userId: 'statly-dev-tester',
            teamId: 'member-1',
            playerId: 'player-1',
            priority: 1,
            status: 'PENDING',
            createdAt: '2026-06-22T00:00:00.000Z',
          },
        ],
        roster: {
          id: 'member-1',
          userId: 'statly-dev-tester',
          teamName: 'Robbo Rockers',
          playerIds: ['owned-1'],
          bench: [],
          emergencies: [],
          leagueId: 'league-1',
          updatedAt: '2026-06-22T00:00:00.000Z',
          createdAt: '2026-06-22T00:00:00.000Z',
        },
        activity: [],
        remainingFAAB: 91,
        waiverPriority: 4,
        initialSettings: { waiverSettings: { system: 'FAAB', faabBudget: 100 } },
        selectedCategories: ['goals', 'tackles', 'inside50s'],
        availablePlayers: [
          {
            id: 'player-1',
            name: 'Darcy Cameron',
            team: 'COL',
            position: 'RUC',
            statlyZScore: 6.85,
            stats: { goals: 0.2, tackles: 4.8, inside50s: 1.1 },
          },
        ],
        playersIndex: {
          'owned-1': { id: 'owned-1', name: 'Nick Daicos', team: 'COL', position: 'MID' },
          'player-1': { id: 'player-1', name: 'Darcy Cameron', team: 'COL', position: 'RUC' },
        },
        nextPlayersCursor: 'player-1',
        activityNextCursor: null,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        'http://localhost:3000/api/leagues/league-1/waivers?playersLimit=100&activityLimit=50',
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining('/api/leagues/league-1/players'),
      expect.anything()
    );
    await waitFor(() => {
      expect(waiverSystemSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          playerPool: expect.objectContaining({
            availablePlayers: [
              {
                id: 'player-1',
                name: 'Darcy Cameron',
                team: 'COL',
                position: 'RUC',
                statlyZScore: 6.85,
                stats: { goals: 0.2, tackles: 4.8, inside50s: 1.1 },
                // The coach's own pending claim holds him on waivers.
                waiverOnly: true,
                waiverOnlyReason: 'PENDING_CLAIM',
              },
            ],
            rosterDropOptions: [
              { id: 'owned-1', name: 'Nick Daicos', team: 'COL', position: 'MID' },
            ],
            selectedCategories: ['goals', 'tackles', 'inside50s'],
            hasMorePlayers: true,
          }),
          userClaims: [expect.objectContaining({ id: 'claim-1', playerName: 'Darcy Cameron' })],
          budget: expect.objectContaining({
            currentBalance: 91,
            waiverPriority: 4,
            waiverSystem: 'FAAB',
            pendingClaimsCount: 1,
          }),
        })
      );
    });
  });

  it('shows the answer sent with the page without asking, and asks when opened again', async () => {
    const initialData = {
      claims: [],
      activity: [],
      remainingFAAB: 91,
      availablePlayers: [
        { id: 'player-1', name: 'Darcy Cameron', team: 'COL', position: 'RUC' as const },
      ],
      nextPlayersCursor: 'player-1',
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ...initialData, remainingFAAB: 40 }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const tab = (
      <LeagueWaiversContainer leagueId="league-1" membersIndex={{}} initialData={initialData} />
    );

    const { unmount } = render(tab);
    expect(screen.getByText('1 players')).toBeTruthy();
    expect(waiverSystemSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        playerPool: expect.objectContaining({ hasMorePlayers: true }),
        budget: expect.objectContaining({ currentBalance: 91, balanceStatus: 'loaded' }),
      })
    );
    expect(fetchMock).not.toHaveBeenCalled();

    unmount();
    render(tab);
    await waitFor(() =>
      expect(waiverSystemSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ budget: expect.objectContaining({ currentBalance: 40 }) })
      )
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('passes on a cancelled claim as cancelled, the day a pending one is decided, and the pool counts', async () => {
    const claim = {
      userId: 'statly-dev-tester',
      teamId: 'member-1',
      playerId: 'player-1',
      priority: 1,
      createdAt: '2026-12-26T01:30:00.000Z',
    };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          claims: [
            { ...claim, id: 'claim-1', status: 'CANCELLED' },
            {
              ...claim,
              id: 'claim-2',
              status: 'PENDING',
              settlesAt: '2026-12-27T19:00:00.000Z',
            },
          ],
          activity: [],
          availablePlayers: [],
          nextPlayersCursor: null,
          playerPool: { total: 12, poolSize: 744, positions: ['DEF', 'MID'] },
        }),
      })
    );

    render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);

    await waitFor(() =>
      expect(waiverSystemSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          userClaims: [
            expect.objectContaining({ id: 'claim-1', status: 'cancelled' }),
            expect.objectContaining({
              id: 'claim-2',
              status: 'pending',
              settlesAt: new Date('2026-12-27T19:00:00.000Z'),
            }),
          ],
          playerPool: expect.objectContaining({
            matchingTotal: 12,
            poolSize: 744,
            positions: ['DEF', 'MID'],
          }),
        })
      )
    );
  });

  it('loads waiver data with the page-level user id when auth context has not hydrated', async () => {
    authState.user = null;
    const player = {
      id: 'player-1',
      name: 'Darcy Cameron',
      team: 'COL',
      position: 'RUC',
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        claims: [],
        roster: {
          id: 'member-1',
          userId: 'statly-dev-tester',
          teamName: 'Robbo Rockers',
          playerIds: [],
          bench: [],
          emergencies: [],
          leagueId: 'league-1',
          updatedAt: '2026-06-22T00:00:00.000Z',
          createdAt: '2026-06-22T00:00:00.000Z',
        },
        activity: [],
        remainingFAAB: 91,
        waiverPriority: 4,
        initialSettings: { waiverSettings: { system: 'FAAB', faabBudget: 100 } },
        selectedCategories: ['goals', 'tackles', 'inside50s'],
        availablePlayers: [player],
        playersIndex: {
          'player-1': { id: 'player-1', name: 'Darcy Cameron', team: 'COL', position: 'RUC' },
        },
        nextPlayersCursor: null,
        activityNextCursor: null,
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <LeagueWaiversContainer
        leagueId="league-1"
        currentUserId="statly-dev-tester"
        membersIndex={{}}
      />
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        'http://localhost:3000/api/leagues/league-1/waivers?playersLimit=100&activityLimit=50',
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });
    await waitFor(() => {
      expect(waiverSystemSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          playerPool: expect.objectContaining({ availablePlayers: [player] }),
          budget: expect.objectContaining({ currentBalance: 91 }),
        })
      );
    });
    expect(screen.getByLabelText('Waiver system')).toBeTruthy();
  });

  it('lets users retry waiver loading after a failed snapshot request', async () => {
    const user = userEvent.setup();
    const player = {
      id: 'player-1',
      name: 'Darcy Cameron',
      team: 'COL',
      position: 'RUC',
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ error: 'Waiver data temporarily unavailable' }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          claims: [],
          roster: {
            id: 'member-1',
            userId: 'statly-dev-tester',
            teamName: 'Robbo Rockers',
            playerIds: [],
            bench: [],
            emergencies: [],
            leagueId: 'league-1',
            updatedAt: '2026-06-22T00:00:00.000Z',
            createdAt: '2026-06-22T00:00:00.000Z',
          },
          activity: [],
          remainingFAAB: 91,
          selectedCategories: ['goals', 'tackles', 'inside50s'],
          availablePlayers: [player],
          playersIndex: {
            'player-1': { id: 'player-1', name: 'Darcy Cameron', team: 'COL', position: 'RUC' },
          },
          nextPlayersCursor: null,
          activityNextCursor: null,
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);

    expect(waiverSystemSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        budget: expect.objectContaining({ balanceStatus: 'loading' }),
        playerPool: expect.objectContaining({ searchStatus: 'searching' }),
      })
    );
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Waiver data temporarily unavailable');
    });
    // Nothing has loaded, so there are no lists to call empty.
    expect(waiverSystemSpy).not.toHaveBeenCalledWith(
      expect.objectContaining({ budget: expect.objectContaining({ balanceStatus: 'failed' }) })
    );

    await user.click(screen.getByRole('button', { name: 'Retry waiver data' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(waiverSystemSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        playerPool: expect.objectContaining({ availablePlayers: [player] }),
        budget: expect.objectContaining({
          currentBalance: 91,
          balanceStatus: 'loaded',
        }),
      })
    );
  });

  it('keeps the loaded free-agent table when claim refresh snapshots omit players', async () => {
    const user = userEvent.setup();
    const player = {
      id: 'player-1',
      name: 'Darcy Cameron',
      team: 'COL',
      position: 'RUC',
      statlyZScore: 6.85,
      stats: { goals: 0.2, tackles: 4.8, inside50s: 1.1 },
    };
    const roster = {
      id: 'member-1',
      userId: 'statly-dev-tester',
      teamName: 'Robbo Rockers',
      playerIds: ['owned-1'],
      bench: [],
      emergencies: [],
      leagueId: 'league-1',
      updatedAt: '2026-06-22T00:00:00.000Z',
      createdAt: '2026-06-22T00:00:00.000Z',
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          claims: [],
          roster,
          activity: [],
          remainingFAAB: 91,
          selectedCategories: ['goals', 'tackles', 'inside50s'],
          availablePlayers: [player],
          playersIndex: {
            'owned-1': { id: 'owned-1', name: 'Nick Daicos', team: 'COL', position: 'MID' },
            'player-1': { id: 'player-1', name: 'Darcy Cameron', team: 'COL', position: 'RUC' },
          },
          nextPlayersCursor: 'player-1',
          activityNextCursor: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ id: 'claim-1', playerId: 'player-1', bidAmount: 1 }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          claims: [
            {
              id: 'claim-1',
              userId: 'statly-dev-tester',
              teamId: 'member-1',
              playerId: 'player-1',
              priority: 1,
              status: 'PENDING',
              bidAmount: 1,
              createdAt: '2026-06-22T00:00:00.000Z',
            },
          ],
          roster,
          activity: [],
          remainingFAAB: 90,
          selectedCategories: ['goals', 'tackles', 'inside50s'],
          availablePlayers: [],
          playersIndex: {
            'player-1': { id: 'player-1', name: 'Darcy Cameron', team: 'COL', position: 'RUC' },
          },
          nextPlayersCursor: null,
          activityNextCursor: null,
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);

    await waitFor(() => {
      expect(waiverSystemSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          playerPool: expect.objectContaining({ availablePlayers: [player] }),
        })
      );
    });

    await user.click(screen.getByRole('button', { name: 'Submit claim' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/leagues/league-1/waivers/submit',
        expect.objectContaining({ method: 'POST' })
      );
    });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        'http://localhost:3000/api/leagues/league-1/waivers?playersLimit=0&activityLimit=50',
        expect.any(Object)
      );
    });
    await waitFor(() => {
      expect(waiverSystemSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          playerPool: expect.objectContaining({
            availablePlayers: [{ ...player, waiverOnly: true, waiverOnlyReason: 'PENDING_CLAIM' }],
          }),
          userClaims: [expect.objectContaining({ id: 'claim-1', playerName: 'Darcy Cameron' })],
          budget: expect.objectContaining({ currentBalance: 90 }),
        })
      );
    });
    expect(await screen.findByText('stored Darcy Cameron')).toBeInTheDocument();
  });

  it('says why adds and claims are closed, and tells the table to offer neither', async () => {
    const closedReason = 'Adds, waiver claims and trades open once the league draft is complete.';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ claims: [], activity: [], availablePlayers: [], closedReason }),
      })
    );

    render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);

    expect(await screen.findByText(closedReason)).toBeInTheDocument();
    expect(waiverSystemSpy).toHaveBeenLastCalledWith(expect.objectContaining({ closed: true }));
  });

  it('returns the server error for a rejected claim without refreshing or a page-level banner', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          claims: [],
          roster: {
            id: 'member-1',
            userId: 'statly-dev-tester',
            teamName: 'Robbo Rockers',
            playerIds: [],
            bench: [],
            emergencies: [],
            leagueId: 'league-1',
            updatedAt: '2026-06-22T00:00:00.000Z',
            createdAt: '2026-06-22T00:00:00.000Z',
          },
          activity: [],
          remainingFAAB: 0,
          selectedCategories: ['goals'],
          availablePlayers: [],
          playersIndex: {},
          nextPlayersCursor: null,
          activityNextCursor: null,
        }),
      })
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ error: 'Insufficient FAAB remaining' }),
      });
    vi.stubGlobal('fetch', fetchMock);

    render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);

    await waitFor(() => {
      expect(waiverSystemSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ budget: expect.objectContaining({ currentBalance: 0 }) })
      );
    });

    await user.click(screen.getByRole('button', { name: 'Submit claim' }));

    expect(await screen.findByText('error Insufficient FAAB remaining')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('reports a saved free-agent add as added even when the refresh after it fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ claims: [], activity: [], remainingFAAB: 7, availablePlayers: [] }),
      })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ success: true }) })
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);

    render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);
    await waitFor(() => {
      expect(waiverSystemSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ budget: expect.objectContaining({ currentBalance: 7 }) })
      );
    });

    await user.click(screen.getByRole('button', { name: 'Add free agent' }));

    expect(await screen.findByText('added')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(
      await screen.findByText(/was added, but this page did not refresh\./)
    ).toBeInTheDocument();
  });

  // The add route answers { error: { message, code } }. Passing that object on as text crashed the
  // whole Waivers tab when React tried to render it.
  it('returns the reason as text when the server refuses a free agent', async () => {
    const user = userEvent.setup();
    const reason =
      'This season is over. Adds, drops, waiver claims and trades open again next season.';
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ claims: [], activity: [], remainingFAAB: 7, availablePlayers: [] }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 409,
        json: async () => ({ success: false, error: { message: reason, code: 'SEASON_OVER' } }),
      });
    vi.stubGlobal('fetch', fetchMock);

    render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);
    await waitFor(() => {
      expect(waiverSystemSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({ budget: expect.objectContaining({ currentBalance: 7 }) })
      );
    });

    await user.click(screen.getByRole('button', { name: 'Add free agent' }));

    expect(await screen.findByText(`error ${reason}`)).toBeInTheDocument();
    // The claim form shows the reason beside the player, so the page does not repeat it.
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('offers a manual waiver run to the commissioner only', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () => new Response(JSON.stringify({ claims: [], activity: [], availablePlayers: [] }))
      )
    );
    const { unmount } = render(<LeagueWaiversContainer leagueId="league-1" />);
    await waitFor(() =>
      expect(waiverSystemSpy.mock.lastCall?.[0].budget.balanceStatus).toBe('loaded')
    );
    expect(screen.queryByRole('button', { name: 'Process due claims' })).not.toBeInTheDocument();
    unmount();

    render(<LeagueWaiversContainer leagueId="league-1" isCommissioner />);
    expect(await screen.findByRole('button', { name: 'Process due claims' })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
