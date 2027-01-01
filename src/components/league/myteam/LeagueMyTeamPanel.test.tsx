import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: authenticatedFetchMock }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const insightsMock = vi.hoisted(() => vi.fn());
vi.mock('./useTeamInsights', () => ({ useTeamInsights: insightsMock }));
const openChatMock = vi.hoisted(() => vi.fn());
vi.mock('@/components/league/social/LeagueSocialWidgetProvider', () => ({
  useLeagueSocialWidget: () => ({ open: openChatMock }),
}));

import { LeagueMyTeamPanel } from './LeagueMyTeamPanel';

const showList = () => window.localStorage.setItem('statly.myTeam.view', 'list');

const future = '2099-10-03T09:30:00.000Z';

function payload(overrides: Record<string, unknown> = {}) {
  return {
    success: true,
    data: {
      requestedRound: 5,
      savedRound: 5,
      carriedFromRound: null,
      players: [{ playerId: 'def-1', slot: 'DEF', slotIndex: 0, lockedAt: null }],
      rosterPlayers: [
        {
          playerId: 'def-1',
          name: 'Dee Fender',
          position: 'DEF',
          club: 'GWS',
          gameStartsAt: future,
          opponent: 'Collingwood',
          isHome: true,
          bye: false,
          injury: null,
        },
        {
          playerId: 'def-2',
          name: 'Back Pocket',
          position: 'DEF',
          club: 'Sydney',
          gameStartsAt: null,
          opponent: null,
          isHome: null,
          bye: true,
          injury: null,
        },
        {
          playerId: 'def-3',
          name: 'Half Back',
          position: 'DEF',
          club: 'Geelong',
          gameStartsAt: future,
          opponent: 'Carlton',
          isHome: false,
          bye: false,
          injury: null,
        },
        {
          playerId: 'mid-1',
          name: 'Mid Fielder',
          position: 'MID',
          club: 'Geelong',
          gameStartsAt: future,
          opponent: 'Carlton',
          isHome: false,
          bye: false,
          injury: { label: 'Hamstring (2-3 weeks)', blocksSelection: true },
        },
        {
          playerId: 'mid-2',
          name: 'Wing Man',
          position: 'MID',
          club: 'Essendon',
          gameStartsAt: future,
          opponent: 'Richmond',
          isHome: true,
          bye: false,
          injury: null,
        },
      ],
      rounds: [
        {
          round: 4,
          aflRound: 18,
          status: 'LOCKED',
          startsAt: '2026-09-24T09:00:00.000Z',
          lockAt: null,
          lockState: 'LOCKED',
        },
        {
          round: 5,
          aflRound: 19,
          status: 'SCHEDULED',
          startsAt: future,
          lockAt: null,
          lockState: 'OPEN',
        },
      ],
      playerStats: null,
      lineupSlots: { DEF: 2, MID: 1, RUC: 0, FWD: 0, UTIL: 0 },
      interchangeSlots: 0,
      lockPolicy: 'INDIVIDUAL_GAME_START',
      setupRequired: false,
      canManageCompetition: false,
      team: {
        memberId: 'member-1',
        teamName: 'Robbo Rockers',
        logoUrl: null,
        record: { wins: 1, losses: 3, draws: 0 },
        rank: 9,
        teams: 10,
      },
      opponentTeam: {
        memberId: 'member-2',
        teamName: 'Hard Ball Gets',
        logoUrl: null,
        record: { wins: 2, losses: 2, draws: 0 },
        rank: 5,
        teams: 10,
      },
      context: {
        round: 5,
        aflRound: 19,
        startsAt: future,
        lockAt: null,
        lockState: 'OPEN',
        opponent: { id: 'member-2', teamName: 'Hard Ball Gets' },
      },
      ...overrides,
    },
  };
}

function respond(body: unknown) {
  return Promise.resolve({ ok: true, json: async () => body });
}

describe('LeagueMyTeamPanel', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
    insightsMock.mockReturnValue(null);
    window.localStorage.clear();
    showList();
    window.history.replaceState(null, '', '/leagues/league-1?tab=lineup');
  });

  it('opens the round in the address and keeps the address on the round shown', async () => {
    window.history.replaceState(null, '', '/leagues/league-1?tab=lineup&round=5');
    authenticatedFetchMock.mockImplementation(() => respond(payload()));
    const { rerender } = render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    await screen.findByText('Round 5 · AFL Round 19 v');
    const lastUrl = () => authenticatedFetchMock.mock.lastCall?.[0];
    expect(lastUrl()).toBe('/api/leagues/league-1/lineups/5');

    // Changes not confirmed hold both the round and the address until the coach agrees.
    fireEvent.click(screen.getByRole('button', { name: 'Fill empty spots' }));
    fireEvent.click(screen.getByRole('button', { name: 'Previous round' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Keep editing' }));
    expect(window.location.search).toBe('?tab=lineup&round=5');
    fireEvent.click(screen.getByRole('button', { name: 'Previous round' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(lastUrl()).toBe('/api/leagues/league-1/lineups/4'));
    expect(window.location.search).toBe('?tab=lineup&round=4');

    window.history.replaceState(null, '', '/leagues/league-1?tab=lineup');
    rerender(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    await waitFor(() => expect(lastUrl()).toBe('/api/leagues/league-1/lineups/next'));
  });

  it('shows the round sent with the page, and asks for it again after another round', async () => {
    authenticatedFetchMock.mockImplementation(() => respond(payload()));
    const panel = () => (
      <LeagueMyTeamPanel
        leagueId="league-1"
        currentUserId="user-1"
        initialData={payload().data as never}
      />
    );
    const { rerender } = render(panel());
    expect(screen.getByText('Round 5 · AFL Round 19 v')).toBeInTheDocument();
    expect(authenticatedFetchMock).not.toHaveBeenCalled();

    const asked = () => authenticatedFetchMock.mock.calls.map(([url]) => url.split('/').at(-1));
    fireEvent.click(screen.getByRole('button', { name: 'Previous round' }));
    await waitFor(() => expect(asked()).toEqual(['4']));
    window.history.replaceState(null, '', '/leagues/league-1?tab=lineup');
    rerender(panel());
    await waitFor(() => expect(asked().at(-1)).toBe('next'));
  });

  it('opens on the next editable round with the matchup, records and fixture context', async () => {
    authenticatedFetchMock.mockImplementation(() => respond(payload()));

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);

    expect(await screen.findByText('Round 5 · AFL Round 19 v')).toBeInTheDocument();
    expect(authenticatedFetchMock).toHaveBeenCalledWith(
      '/api/leagues/league-1/lineups/next',
      expect.anything(),
      'user-1'
    );
    expect(screen.getByText('9th of 10 · 1–3')).toBeInTheDocument();
    expect(screen.getByText('2–2 · 5th')).toBeInTheDocument();
    expect(screen.getByText('2 empty spots')).toBeInTheDocument();
    const firstDef = screen.getByRole('row', { name: 'DEF 1: Dee Fender' });
    expect(within(firstDef).getByText('v COL')).toBeInTheDocument();
    const benchBye = screen.getByRole('row', { name: 'Bench: Back Pocket' });
    expect(within(benchBye).getAllByText('BYE').length).toBeGreaterThan(0);
    const injured = screen.getByRole('row', { name: 'Bench: Mid Fielder' });
    expect(within(injured).getByTitle('Hamstring (2-3 weeks)')).toBeInTheDocument();
  });

  it("shows a No Losers player's club season record beside his fixture (BR-42)", async () => {
    const base = payload();
    authenticatedFetchMock.mockImplementation(() =>
      respond(
        payload({
          rosterPlayers: base.data.rosterPlayers.map((player, index) =>
            index === 0 ? { ...player, clubRecord: { wins: 8, losses: 3, draws: 1 } } : player
          ),
        })
      )
    );

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);

    const firstDef = await screen.findByRole('row', { name: 'DEF 1: Dee Fender' });
    expect(within(firstDef).getAllByText('8-3-1').length).toBeGreaterThan(0);
    expect(
      within(firstDef).getAllByText('Club record 8 wins, 3 losses, 1 draw').length
    ).toBeGreaterThan(0);
    // Other formats send no record and show none.
    const otherDef = screen.getByRole('row', { name: 'Bench: Back Pocket' });
    expect(within(otherDef).queryByText(/Club record/)).toBeNull();
  });

  it('shows the lineup lock time in the league timezone, labelled', async () => {
    const lockAt = '2099-10-03T09:30:00.000Z';
    authenticatedFetchMock.mockImplementation(() =>
      respond(
        payload({
          lockPolicy: 'ROUND_START',
          context: { ...payload().data.context, lockAt },
        })
      )
    );
    render(
      <LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" timeZone="Australia/Perth" />
    );

    expect(await screen.findByText(/^Locks Sat,? 3 Oct,? 5:30\spm AWST$/)).toBeInTheDocument();
  });

  it('fills empty spots with fit players, then saves only when the change is confirmed', async () => {
    authenticatedFetchMock.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === 'PATCH' ? respond({ success: true, data: {} }) : respond(payload())
    );

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fill empty spots' }));

    expect(screen.getByRole('row', { name: 'DEF 2: Half Back' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'MID 1: Wing Man' })).toBeInTheDocument();
    expect(screen.getByText('Ready')).toBeInTheDocument();
    expect(screen.getByText('2 changes to confirm')).toBeInTheDocument();
    expect(
      authenticatedFetchMock.mock.calls.some(
        ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH'
      )
    ).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Confirm lineup' }));
    await waitFor(() =>
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/leagues/league-1/lineups/5',
        expect.objectContaining({ method: 'PATCH' }),
        'user-1'
      )
    );
    const patchCall = authenticatedFetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH'
    );
    expect(JSON.parse(String((patchCall?.[1] as RequestInit).body)).players).toEqual(
      expect.arrayContaining([
        { playerId: 'def-1', slot: 'DEF', slotIndex: 0 },
        { playerId: 'def-3', slot: 'DEF', slotIndex: 1 },
        { playerId: 'mid-2', slot: 'MID', slotIndex: 0 },
      ])
    );
    expect(await screen.findByText(/^Confirmed /)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unconfirmed changes' })).not.toBeInTheDocument();
  });

  it('replaces a player on a bye in one press, and leaves the coach to confirm it', async () => {
    authenticatedFetchMock.mockImplementation(() =>
      respond(
        payload({
          players: [
            { playerId: 'def-2', slot: 'DEF', slotIndex: 0, lockedAt: null },
            { playerId: 'def-1', slot: 'DEF', slotIndex: 1, lockedAt: null },
            { playerId: 'mid-2', slot: 'MID', slotIndex: 0, lockedAt: null },
          ],
        })
      )
    );
    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    const replace = await screen.findByRole('button', { name: 'Replace bye and injured' });
    fireEvent.click(screen.getByRole('button', { name: 'Field' }));
    expect(
      screen
        .getByRole('button', { name: 'DEF 1: Back Pocket, bye' })
        .querySelector('[data-glyph="BYE"]')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    fireEvent.click(replace);

    expect(screen.getByRole('row', { name: 'DEF 1: Half Back' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'DEF 2: Dee Fender' })).toBeInTheDocument();
    expect(screen.getByText('1 change to confirm')).toBeInTheDocument();
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);
    expect(replace).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Round 5 lineup' })).toHaveFocus();
  });

  it('keeps the keyboard in the lineup through a move and a save', async () => {
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) =>
      init?.method === 'PATCH' ? respond({ success: true, data: {} }) : respond(payload())
    );
    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);

    const move = await screen.findByRole('button', { name: 'Move Dee Fender from DEF 1' });
    move.focus();
    fireEvent.click(move);
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();

    const bench = screen.getByRole('button', { name: 'Move Dee Fender to the bench' });
    bench.focus();
    fireEvent.click(bench);
    expect(screen.getByRole('button', { name: 'Add a player to DEF 1' })).toHaveFocus();

    const save = screen.getByRole('button', { name: 'Confirm lineup' });
    save.focus();
    fireEvent.click(save);
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Round 5 lineup' })).toHaveFocus()
    );
  });

  it('shows the lineup the server stored, not the one it was sent', async () => {
    // The server kept Dee Fender in DEF 1 and stored no midfielder.
    const stored = [{ playerId: 'def-1', slot: 'DEF', slotIndex: 0, lockedAt: null }];
    authenticatedFetchMock.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === 'PATCH'
        ? respond({ success: true, data: { round: 5, players: stored } })
        : respond(payload())
    );

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fill empty spots' }));
    expect(screen.getByRole('row', { name: 'MID 1: Wing Man' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm lineup' }));

    expect(await screen.findByText(/^Confirmed /)).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'DEF 1: Dee Fender' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'DEF 2: empty' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'MID 1: empty' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unconfirmed changes' })).not.toBeInTheDocument();
  });

  it('reloads the stored lineup when the save response does not include it', async () => {
    let gets = 0;
    authenticatedFetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') return respond({ success: true, data: null });
      gets += 1;
      return respond(
        gets === 1
          ? payload()
          : payload({ players: [{ playerId: 'mid-2', slot: 'MID', slotIndex: 0, lockedAt: null }] })
      );
    });

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fill empty spots' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm lineup' }));

    expect(await screen.findByText(/^Confirmed /)).toBeInTheDocument();
    expect(gets).toBe(2);
    expect(screen.getByRole('row', { name: 'DEF 1: empty' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'MID 1: Wing Man' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unconfirmed changes' })).not.toBeInTheDocument();
  });

  it('keeps unconfirmed changes and shows the error when the save fails', async () => {
    authenticatedFetchMock.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === 'PATCH'
        ? Promise.resolve({
            ok: false,
            json: async () => ({ error: 'Invalid lineup', details: ['This round is locked.'] }),
          })
        : respond(payload())
    );

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fill empty spots' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm lineup' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved: This round is locked.');
    expect(screen.getByRole('row', { name: 'MID 1: Wing Man' })).toBeInTheDocument();
    expect(screen.getByText('2 changes to confirm')).toBeInTheDocument();
  });

  it('holds moves while a save runs, then drops only the player who left the squad', async () => {
    const refused = 'Wing Man is no longer in your squad.';
    let answer: (value: unknown) => void = () => undefined;
    let gets = 0;
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === 'PATCH') return new Promise((resolve) => (answer = resolve));
      const next = payload();
      return respond(
        gets++ === 0
          ? next
          : payload({
              rosterPlayers: next.data.rosterPlayers.filter((player) => player.name !== 'Wing Man'),
            })
      );
    });

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fill empty spots' }));
    expect(screen.getAllByRole('button', { name: /^Move / }).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm lineup' }));
    expect(screen.queryByRole('button', { name: /^Move / })).not.toBeInTheDocument();

    answer({
      ok: false,
      json: async () => ({ code: 'INVALID_LINEUP', details: [refused] }),
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(`Not saved: ${refused}`);
    await waitFor(() => expect(screen.queryByText('Wing Man')).not.toBeInTheDocument());
    expect(screen.getByText('1 change to confirm')).toBeInTheDocument();
  });

  it('loads what another device saved and keeps your changes on top to check', async () => {
    const movedElsewhere = payload({
      players: [{ playerId: 'def-2', slot: 'DEF', slotIndex: 0, lockedAt: null }],
    });
    const clash = 'This lineup was changed on another device after you opened it.';
    const bodies: Array<{ base: unknown; players: Array<{ playerId: string }> }> = [];
    let gets = 0;
    authenticatedFetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method !== 'PATCH') return respond(gets++ === 0 ? payload() : movedElsewhere);
      bodies.push(JSON.parse(String(init.body)) as (typeof bodies)[number]);
      return bodies.length === 1
        ? Promise.resolve({
            ok: false,
            json: async () => ({ code: 'LINEUP_CHANGED', details: [clash] }),
          })
        : respond({ success: true, data: { players: [] } });
    });

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fill empty spots' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm lineup' }));

    // The other device's Def 1 stays, because this coach never touched that spot.
    expect(await screen.findByRole('row', { name: 'DEF 1: Back Pocket' })).toBeInTheDocument();
    expect(screen.getByText(new RegExp(clash))).toBeInTheDocument();
    expect(screen.getByText('2 changes to confirm')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'MID 1: Wing Man' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Confirm lineup' }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies.map(({ base }) => base)).toEqual([
      [{ playerId: 'def-1', slot: 'DEF', slotIndex: 0 }],
      [{ playerId: 'def-2', slot: 'DEF', slotIndex: 0 }],
    ]);
    expect(bodies[1].players.map(({ playerId }) => playerId)).toContain('def-2');
  });

  it('keeps unconfirmed changes when a player is dropped', async () => {
    let dropped = false;
    authenticatedFetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === 'POST') dropped = true;
      const answer = payload();
      return respond(
        dropped
          ? payload({
              rosterPlayers: answer.data.rosterPlayers.filter((row) => row.playerId !== 'def-2'),
            })
          : answer
      );
    });
    const onUnsavedChange = vi.fn();

    render(
      <LeagueMyTeamPanel
        leagueId="league-1"
        currentUserId="user-1"
        onUnsavedChange={onUnsavedChange}
      />
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Fill empty spots' }));
    expect(onUnsavedChange).toHaveBeenLastCalledWith(2);
    fireEvent.click(screen.getByRole('button', { name: 'Drop Back Pocket' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Drop player' }));

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Drop Back Pocket' })).not.toBeInTheDocument()
    );
    expect(screen.getByText('2 changes to confirm')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'MID 1: Wing Man' })).toBeInTheDocument();
  });

  it.each([
    [
      { error: 'A bite is waiting on your team.', code: 'BITE_PENDING' },
      'Not dropped. A bite is waiting on your team (BITE_PENDING). A bite is waiting on your team.',
    ],
    [
      { error: { message: 'Opens Thursday 7:00 pm.', code: 'BLOODSUCKER_WINDOW_OPEN' } },
      "Not dropped. The Bloodsucker's exclusive window is open (BLOODSUCKER_WINDOW_OPEN). Opens Thursday 7:00 pm.",
    ],
    [
      { error: { message: "Back Pocket's game has started.", code: 'PLAYER_LOCKED' } },
      "Not dropped. This player is locked (PLAYER_LOCKED). Back Pocket's game has started.",
    ],
    [
      { error: 'Keep one player.', code: 'A_CODE_FROM_LATER' },
      'Not dropped. The server refused this (A_CODE_FROM_LATER). Keep one player.',
    ],
  ])('keeps the code when a drop is refused (NFR-5)', async (body, shown) => {
    authenticatedFetchMock.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === 'POST'
        ? Promise.resolve({ ok: false, status: 409, json: async () => body })
        : respond(payload())
    );

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Drop Back Pocket' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Drop player' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(shown);
    expect(screen.getByRole('row', { name: 'Bench: Back Pocket' })).toBeInTheDocument();
  });

  it('does not offer a drop the server will refuse, and says why', async () => {
    const base = payload();
    const reason = "Back Pocket's game has started; he can be dropped after the round ends.";
    const rosterPlayers = base.data.rosterPlayers.map((player) =>
      player.name === 'Back Pocket' ? { ...player, dropLockedReason: reason } : player
    );
    authenticatedFetchMock.mockImplementation(() => respond(payload({ rosterPlayers })));
    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);

    const row = await screen.findByRole('row', { name: 'Bench: Back Pocket' });
    expect(within(row).getByText(reason)).toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /^Drop/ })).not.toBeInTheDocument();
    // The next round is open, so he can still be picked for it.
    expect(within(row).getAllByRole('button').length).toBeGreaterThan(0);
  });

  it('fills with a player listed as Test, keeping his injury label', async () => {
    const base = payload();
    const rosterPlayers = base.data.rosterPlayers.map((player) =>
      player.playerId === 'mid-2'
        ? { ...player, injury: { label: 'Knee (Test)', blocksSelection: false } }
        : player
    );
    authenticatedFetchMock.mockImplementation(() => respond(payload({ rosterPlayers })));

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Fill empty spots' }));

    const testPlayer = screen.getByRole('row', { name: 'MID 1: Wing Man' });
    // Listed but still selectable: a warning, not the injured tone.
    expect(within(testPlayer).getByTitle('Knee (Test)')).toHaveClass('bg-warning');
    fireEvent.click(screen.getByRole('button', { name: 'Field' }));
    expect(
      screen.getByRole('button', { name: /^MID 1: Wing Man, listed \(Knee \(Test\)\)/ })
    ).toBeInTheDocument();
  });

  it('only offers spots a player can play, and Discard restores the team', async () => {
    authenticatedFetchMock.mockImplementation(() => respond(payload()));

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add a player to MID 1' }));
    expect(
      screen.getByText('Filling MID 1: choose a bench player who can play MID.')
    ).toBeInTheDocument();
    // Defenders are not offered for a MID spot.
    expect(screen.queryByRole('button', { name: 'Add Half Back to MID 1' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add Wing Man to MID 1' }));
    expect(screen.getByRole('row', { name: 'MID 1: Wing Man' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Move Dee Fender from DEF 1' }));
    expect(screen.queryByRole('button', { name: 'Swap Dee Fender with Wing Man' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Move here: Dee Fender to DEF 2' }));
    expect(screen.getByRole('row', { name: 'DEF 2: Dee Fender' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Move Dee Fender from DEF 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Dee Fender to the bench' }));
    expect(screen.getByRole('row', { name: 'Bench: Dee Fender' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByRole('row', { name: 'DEF 1: Dee Fender' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'MID 1: empty' })).toBeInTheDocument();
  });

  it('leads to free agents for a position nobody in the squad can play', async () => {
    authenticatedFetchMock.mockImplementation(() =>
      respond(payload({ lineupSlots: { DEF: 1, MID: 0, RUC: 1, FWD: 0, UTIL: 0 } }))
    );
    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);

    const href = '/leagues/league-1?tab=waivers&position=RUC';
    expect(await screen.findByRole('link', { name: 'Find a RUC' })).toHaveAttribute('href', href);
    fireEvent.click(screen.getByRole('button', { name: 'Add a player to RUC 1' }));
    const row = screen.getByRole('row', { name: /^RUC 1/ });
    expect(within(row).getByRole('link', { name: 'Find a RUC' })).toHaveAttribute('href', href);
  });

  it('numbers interchange spots from 1, in the table and in an autosub', async () => {
    authenticatedFetchMock.mockImplementation(() =>
      respond(
        payload({
          interchangeSlots: 1,
          players: [{ playerId: 'def-1', slot: 'INTERCHANGE', slotIndex: 0, lockedAt: null }],
          autosubs: [
            {
              id: 'sub-1',
              outgoingPlayerId: 'def-3',
              outgoingPlayerName: 'Half Back',
              replacementPlayerId: 'def-1',
              replacementPlayerName: 'Dee Fender',
              interchangeSlotIndex: 0,
            },
          ],
        })
      )
    );
    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);

    const row = await screen.findByRole('row', { name: 'INT 1: Dee Fender' });
    expect(within(row).getByText('INT 1')).toBeInTheDocument();
    expect(within(row).getByTitle('Stepped in from INT 1 for Half Back')).toBeInTheDocument();
  });

  it('shows the spot of a player who played and then left the squad as taken', async () => {
    const base = payload();
    const [player, ...squad] = base.data.rosterPlayers;
    authenticatedFetchMock.mockImplementation(() =>
      respond(
        payload({
          players: [
            { playerId: 'def-1', slot: 'DEF', slotIndex: 0, lockedAt: '2026-10-01T09:30:00.000Z' },
          ],
          rosterPlayers: squad,
          departedPlayers: [player],
        })
      )
    );

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    const row = await screen.findByRole('row', { name: 'DEF 1: Dee Fender' });
    expect(within(row).getByText('Left squad')).toBeInTheDocument();
    expect(screen.getByText(/so they keep their spot for this round/)).toBeInTheDocument();
    expect(within(row).getAllByText('Locked').length).toBeGreaterThan(0);
    expect(within(row).queryByRole('button')).toBeNull();
    // On the field he can be looked at, not moved.
    fireEvent.click(screen.getByRole('button', { name: 'Field' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'DEF 1: Dee Fender, locked, left the squad' })
    );
    const card = screen.getByRole('region', { name: 'Selected player' });
    expect(within(card).getByText('Left squad')).toBeInTheDocument();
    expect(within(card).queryByRole('button')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.queryByRole('row', { name: 'Bench: Dee Fender' })).toBeNull();
  });

  it('presents an unsaved default team as ready, and flags players out of position', async () => {
    authenticatedFetchMock.mockImplementation(() =>
      respond(
        payload({
          savedRound: null,
          defaultSource: 'AUTO',
          players: [
            { playerId: 'def-1', slot: 'DEF', slotIndex: 0, lockedAt: null },
            { playerId: 'def-3', slot: 'DEF', slotIndex: 1, lockedAt: null },
            { playerId: 'def-2', slot: 'MID', slotIndex: 0, lockedAt: null },
          ],
        })
      )
    );

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);

    expect(await screen.findByText(/^Default: picked by position/)).toBeInTheDocument();
    expect(screen.getByText('1 out of position')).toBeInTheDocument();
    const outOfPosition = screen.getByRole('row', { name: 'MID 1: Back Pocket' });
    expect(within(outOfPosition).getByTitle("Listed DEF, can't play MID")).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Unconfirmed changes' })).not.toBeInTheDocument();
  });

  it('shows a locked round read-only and offers the next round to set', async () => {
    authenticatedFetchMock.mockImplementation((url: string) =>
      respond(
        url.endsWith('/lineups/4')
          ? payload({
              requestedRound: 4,
              context: {
                round: 4,
                aflRound: 18,
                startsAt: '2026-09-24T09:00:00.000Z',
                lockAt: null,
                lockState: 'LOCKED',
                opponent: { id: 'member-3', teamName: 'Centre Square Crew' },
              },
            })
          : payload()
      )
    );

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    await screen.findByText('Round 5 · AFL Round 19 v');
    fireEvent.change(screen.getByLabelText('Round'), { target: { value: '4' } });

    expect(await screen.findByText('Locked')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Move / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Fill empty spots' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Set Round 5 team' }));
    await waitFor(() =>
      expect(authenticatedFetchMock).toHaveBeenLastCalledWith(
        '/api/leagues/league-1/lineups/5',
        expect.anything(),
        'user-1'
      )
    );
  });

  it('moves players on the field, and keeps the moves when the list is opened', async () => {
    window.localStorage.clear();
    authenticatedFetchMock.mockImplementation((url: string, init?: RequestInit) =>
      init?.method === 'PATCH' ? respond({ success: true, data: {} }) : respond(payload())
    );
    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);

    expect(await screen.findByRole('heading', { name: 'On the field' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    const card = () => within(screen.getByRole('region', { name: 'Selected player' }));
    // The first player on the ground is in view to start with.
    expect(card().getByRole('link', { name: 'Dee Fender' })).toBeInTheDocument();

    // Tapping a defender lights up the free DEF spot and nothing else; tapping again lets go.
    fireEvent.click(screen.getByRole('button', { name: 'DEF 1: Dee Fender' }));
    const dee = screen.getByRole('button', { name: 'DEF 1: Dee Fender, selected' });
    expect(dee).toHaveAttribute('aria-pressed', 'true');
    expect(card().getByText(/^Moving Dee Fender/)).toBeInTheDocument();
    expect(card().getByRole('button', { name: 'Move Dee Fender to the bench' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'MID 1: empty' })).toBeInTheDocument();
    fireEvent.click(dee);
    expect(screen.queryByText(/^Moving Dee Fender/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'DEF 1: Dee Fender' }));
    fireEvent.click(screen.getByRole('button', { name: 'DEF 2: empty, select to move here' }));
    expect(screen.getByRole('button', { name: 'DEF 2: Dee Fender' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    // An empty spot can be filled from the bench beside the ground.
    fireEvent.click(screen.getByRole('button', { name: 'MID 1: empty' }));
    expect(card().getByRole('heading', { name: 'MID 1 is empty' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Bench: Half Back' })).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole('button', { name: 'Bench: Wing Man, select to put in the lineup' })
    );
    expect(screen.getByRole('button', { name: /^MID 1: Wing Man/ })).toBeInTheDocument();
    expect(card().getByRole('link', { name: 'Wing Man' })).toBeInTheDocument();

    // The list shows the same unconfirmed moves, and this browser opens on it next time.
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
    expect(screen.getByRole('row', { name: 'DEF 2: Dee Fender' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'MID 1: Wing Man' })).toBeInTheDocument();
    expect(screen.getByText(/changes? to confirm$/)).toBeInTheDocument();
    expect(window.localStorage.getItem('statly.myTeam.view')).toBe('list');

    fireEvent.click(screen.getByRole('button', { name: 'Confirm lineup' }));
    await waitFor(() =>
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/leagues/league-1/lineups/5',
        expect.objectContaining({ method: 'PATCH' }),
        'user-1'
      )
    );
    const patchCall = authenticatedFetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === 'PATCH'
    );
    expect(JSON.parse(String((patchCall?.[1] as RequestInit).body)).players).toEqual(
      expect.arrayContaining([
        { playerId: 'def-1', slot: 'DEF', slotIndex: 1 },
        { playerId: 'mid-2', slot: 'MID', slotIndex: 0 },
      ])
    );
  });

  it('offers one set of buttons for a bench player in view, and keeps the keyboard there', async () => {
    window.localStorage.clear();
    authenticatedFetchMock.mockImplementation(() => respond(payload()));
    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);
    const card = () => within(screen.getByRole('region', { name: 'Selected player' }));

    const add = await screen.findByRole('button', { name: 'Add Half Back to the lineup' });
    add.focus();
    fireEvent.click(add);
    // The row's button has gone to the card, so the keyboard moves to the player.
    expect(screen.getByRole('button', { name: 'Bench: Half Back, selected' })).toHaveFocus();
    expect(screen.getAllByRole('button', { name: 'Cancel' })).toHaveLength(1);
    fireEvent.click(card().getByRole('button', { name: 'Cancel' }));
    expect(screen.getAllByRole('button', { name: 'Add Half Back to the lineup' })).toHaveLength(1);
    expect(card().getByRole('button', { name: 'Drop Half Back' })).toBeInTheDocument();

    // Benching from the card leaves the keyboard on the card's button.
    fireEvent.click(screen.getByRole('button', { name: 'DEF 1: Dee Fender' }));
    const toBench = card().getByRole('button', { name: 'Move Dee Fender to the bench' });
    toBench.focus();
    fireEvent.click(toBench);
    expect(card().getByRole('button', { name: 'Add Dee Fender to the lineup' })).toHaveFocus();
  });

  it('computes volume-weighted pooled DE% in On-field total, marks LOW_WINS headers, and shows unconfirmed swap deltas', async () => {
    authenticatedFetchMock.mockImplementation(() =>
      respond(
        payload({
          interchangeSlots: 1,
          players: [
            { playerId: 'def-1', slot: 'DEF', slotIndex: 0, lockedAt: null },
            { playerId: 'def-2', slot: 'INTERCHANGE', slotIndex: 0, lockedAt: null },
          ],
          playerStats: {
            context: {
              basis: 'PER_GAME',
              period: 'SEASON',
              season: 2026,
              availableSeasons: [2026],
              dataThrough: '2026-07-01',
            },
            columns: [
              {
                key: 'goals',
                label: 'Goals',
                shortLabel: 'G',
                format: 'number',
                direction: 'HIGH_WINS',
              },
              {
                key: 'clangers',
                label: 'Clangers',
                shortLabel: 'CG',
                format: 'number',
                direction: 'LOW_WINS',
              },
              {
                key: 'disposalEffPct',
                label: 'Disposal Efficiency %',
                shortLabel: 'DE%',
                format: 'percentage',
                direction: 'HIGH_WINS',
              },
            ],
            playersById: {
              'def-1': {
                gamesPlayed: 10,
                values: { goals: 1, clangers: 3, disposalEffPct: 80 },
                ratioInputs: { disposalEffPct: { numerator: 20, denominator: 25 } },
              },
              'def-2': {
                gamesPlayed: 10,
                values: { goals: 9, clangers: 9, disposalEffPct: 10 },
                ratioInputs: { disposalEffPct: { numerator: 1, denominator: 10 } },
              },
              'def-3': {
                gamesPlayed: 10,
                values: { goals: 0.5, clangers: 1, disposalEffPct: 50 },
                ratioInputs: { disposalEffPct: { numerator: 5, denominator: 10 } },
              },
              'mid-2': {
                gamesPlayed: 10,
                values: { goals: 2, clangers: 2, disposalEffPct: 75 },
                ratioInputs: { disposalEffPct: { numerator: 15, denominator: 20 } },
              },
            },
          },
        })
      )
    );

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);

    const lineupTable = within(
      await screen.findByRole('table', { name: /Round 5 lineup by position/i })
    );
    // LOW_WINS header is marked in text and title; HIGH_WINS is not.
    expect(lineupTable.getByRole('columnheader', { name: /^CG.*lower wins/i })).toBeInTheDocument();
    expect(lineupTable.getByRole('columnheader', { name: /^G$/ })).toBeInTheDocument();
    expect(
      lineupTable.getByTitle('Clangers, season average per game (lower wins)')
    ).toBeInTheDocument();

    // Confirmed lineup: only def-1 is on field (def-2 in INTERCHANGE is excluded).
    const totalRow = () => lineupTable.getByRole('row', { name: /On-field total/i });
    const statCells = () => within(totalRow()).getAllByRole('cell').slice(2);
    expect(statCells().map((cell) => cell.textContent)).toEqual(['1.0', '3.0', '80.0%']);

    // Filling empty spots makes lineup dirty and updates pooled DE% (40/55 = 72.7%) + deltas.
    fireEvent.click(screen.getByRole('button', { name: 'Fill empty spots' }));
    expect(statCells()[0]).toHaveTextContent('3.5');
    expect(statCells()[0]).toHaveTextContent('+2.5');
    expect(statCells()[1]).toHaveTextContent('6');
    expect(statCells()[1]).toHaveTextContent('+3');
    expect(statCells()[2]).toHaveTextContent('72.7%');
    expect(statCells()[2]).toHaveTextContent('−7.3%');

    // Discarding removes the unconfirmed deltas and restores the confirmed totals.
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(statCells().map((cell) => cell.textContent)).toEqual(['1.0', '3.0', '80.0%']);
  });

  it('compares starter averages against the opponent in a disclosure and updates W/L/D chips live on swap', async () => {
    authenticatedFetchMock.mockImplementation(() =>
      respond(
        payload({
          players: [{ playerId: 'def-1', slot: 'DEF', slotIndex: 0, lockedAt: null }],
          playerStats: {
            context: {
              basis: 'PER_GAME',
              period: 'SEASON',
              season: 2026,
              availableSeasons: [2026],
              dataThrough: '2026-07-01',
            },
            columns: [
              {
                key: 'goals',
                label: 'Goals',
                shortLabel: 'G',
                format: 'number',
                direction: 'HIGH_WINS',
              },
              {
                key: 'clangers',
                label: 'Clangers',
                shortLabel: 'CG',
                format: 'number',
                direction: 'LOW_WINS',
              },
              {
                key: 'disposalEffPct',
                label: 'Disposal Efficiency %',
                shortLabel: 'DE%',
                format: 'percentage',
                direction: 'HIGH_WINS',
              },
            ],
            playersById: {
              'def-1': {
                gamesPlayed: 10,
                values: { goals: 1, clangers: 3, disposalEffPct: 80 },
                ratioInputs: { disposalEffPct: { numerator: 20, denominator: 25 } },
              },
              'def-3': {
                gamesPlayed: 10,
                values: { goals: 0.5, clangers: 1, disposalEffPct: 50 },
                ratioInputs: { disposalEffPct: { numerator: 5, denominator: 10 } },
              },
              'mid-2': {
                gamesPlayed: 10,
                values: { goals: 2, clangers: 2, disposalEffPct: 75 },
                ratioInputs: { disposalEffPct: { numerator: 15, denominator: 20 } },
              },
            },
          },
          matchupComparison: {
            mode: 'open',
            opponentName: 'Hard Ball Gets',
            categories: [
              {
                key: 'goals',
                label: 'Goals',
                shortLabel: 'G',
                direction: 'HIGH_WINS',
                yourValue: null,
                opponentValue: 2,
              },
              {
                key: 'clangers',
                label: 'Clangers',
                shortLabel: 'CG',
                direction: 'LOW_WINS',
                yourValue: null,
                opponentValue: 4,
              },
              {
                key: 'disposalEffPct',
                label: 'Disposal Efficiency %',
                shortLabel: 'DE%',
                direction: 'HIGH_WINS',
                yourValue: null,
                opponentValue: 75,
              },
            ],
          },
        })
      )
    );

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);

    const readiness = await screen.findByRole('region', { name: 'Lineup readiness' });
    const summary = within(readiness).getByText('Compare starter averages with Hard Ball Gets', {
      selector: 'summary',
    });
    expect(summary.tagName).toBe('SUMMARY');
    fireEvent.click(summary);

    const compareTable = within(
      within(readiness).getByRole('table', {
        name: 'Compare starter averages with Hard Ball Gets',
      })
    );
    // Initial on-field (def-1 only): Goals 1 vs 2 (lost), Clangers 3 vs 4 LOW_WINS (won), DE% 80.0% vs 75.0% (won).
    expect(compareTable.getByText('Goals: lost')).toBeInTheDocument();
    expect(compareTable.getByText('Clangers: won')).toBeInTheDocument();
    expect(compareTable.getByText('Disposal Efficiency %: won')).toBeInTheDocument();

    // Filling empty spots adds def-3 & mid-2: Goals 3.5 vs 2 (flips to won), Clangers 6 vs 4 (flips to lost), pooled DE% 72.7% vs 75.0% (flips to lost).
    fireEvent.click(screen.getByRole('button', { name: 'Fill empty spots' }));
    expect(compareTable.getByText('Goals: won')).toBeInTheDocument();
    expect(compareTable.getByText('Clangers: lost')).toBeInTheDocument();
    expect(compareTable.getByText('Disposal Efficiency %: lost')).toBeInTheDocument();
  });

  it('shows round category scores in the disclosure when the matchup is live or locked', async () => {
    authenticatedFetchMock.mockImplementation(() =>
      respond(
        payload({
          context: {
            round: 5,
            aflRound: 19,
            startsAt: '2026-09-24T09:00:00.000Z',
            lockAt: null,
            lockState: 'LOCKED',
            opponent: { id: 'member-2', teamName: 'Hard Ball Gets' },
          },
          matchupComparison: {
            mode: 'live',
            opponentName: 'Hard Ball Gets',
            categories: [
              {
                key: 'goals',
                label: 'Goals',
                shortLabel: 'G',
                direction: 'HIGH_WINS',
                yourValue: 14,
                opponentValue: 10,
                result: 'won',
              },
              {
                key: 'clangers',
                label: 'Clangers',
                shortLabel: 'CG',
                direction: 'LOW_WINS',
                yourValue: 20,
                opponentValue: 20,
                result: 'drawn',
              },
            ],
          },
        })
      )
    );

    render(<LeagueMyTeamPanel leagueId="league-1" currentUserId="user-1" />);

    const readiness = await screen.findByRole('region', { name: 'Lineup readiness' });
    const summary = within(readiness).getByText('Round 5 category scores vs Hard Ball Gets', {
      selector: 'summary',
    });
    expect(summary.tagName).toBe('SUMMARY');
    fireEvent.click(summary);

    const compareTable = within(
      within(readiness).getByRole('table', {
        name: 'Round 5 category scores vs Hard Ball Gets',
      })
    );
    expect(compareTable.getByText('Goals: won')).toBeInTheDocument();
    expect(compareTable.getByText('Clangers: drawn')).toBeInTheDocument();
  });
});

describe('another coach’s team', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
    openChatMock.mockReset();
    insightsMock.mockReturnValue(null);
    window.localStorage.clear();
  });

  it('shows their lineup with a Trade link for each player and nothing to change', async () => {
    insightsMock.mockReturnValue({
      form: ['W', 'L'],
      strengths: {
        teamCount: 10,
        provisional: false,
        categories: [{ key: 'tackles', label: 'Tackles', rank: 2 }],
      },
    });
    authenticatedFetchMock.mockImplementation(() =>
      respond(payload({ savedRound: null, defaultSource: 'AUTO' }))
    );
    render(
      <LeagueMyTeamPanel
        leagueId="league-1"
        currentUserId="user-1"
        viewedTeam={{ memberId: 'member-2', teamName: 'Hard Ball Gets', coachName: 'Sam' }}
      />
    );

    expect(await screen.findByRole('link', { name: 'Trade for Dee Fender' })).toHaveAttribute(
      'href',
      '/leagues/league-1/trades?playerId=def-1&ownerMemberId=member-2'
    );
    expect(screen.getByRole('link', { name: 'Trade for Back Pocket' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hard Ball Gets' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Offer a trade' })).toHaveAttribute(
      'href',
      '/leagues/league-1/trades?ownerMemberId=member-2'
    );
    expect(authenticatedFetchMock.mock.calls[0][0]).toContain('?memberId=member-2');
    expect(screen.getByRole('img', { name: 'Last 2: W L' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Strengths' })).getByText('2nd')
    ).toBeInTheDocument();
    // Pressing a player shows them, and never starts a move.
    fireEvent.click(screen.getByRole('button', { name: /^Bench: Half Back/ }));
    expect(
      within(screen.getByRole('region', { name: 'Selected player' })).getByRole('link', {
        name: 'Half Back',
      })
    ).toBeInTheDocument();
    for (const name of [/^Move /, /^Drop /, /^Add /, /Fill empty/, /Replace bye/, /^Set Round/]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.getByText(/Not confirmed yet/)).toBeInTheDocument();
    expect(screen.queryByText(/your/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Message Hard Ball Gets' }));
    expect(openChatMock).toHaveBeenCalledWith({
      leagueId: 'league-1',
      view: 'chat',
      coach: { memberId: 'member-2', teamName: 'Hard Ball Gets' },
    });
  });
});
