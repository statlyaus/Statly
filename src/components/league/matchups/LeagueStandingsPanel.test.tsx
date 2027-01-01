import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: authenticatedFetchMock }));
// Next's hook follows the browser's own history calls, as well as Back.
vi.mock('next/navigation', async () => {
  const { useMemo, useSyncExternalStore } = await import('react');
  const listeners = new Set<() => void>();
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = window.history[method].bind(window.history);
    window.history[method] = (...args) => {
      original(...args);
      listeners.forEach((listener) => listener());
    };
  }
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    window.addEventListener('popstate', listener);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('popstate', listener);
    };
  };
  return {
    useSearchParams: () => {
      const search = useSyncExternalStore(subscribe, () => window.location.search);
      return useMemo(() => new URLSearchParams(search), [search]);
    },
  };
});

import { useLeagueStandings } from '@/components/league/useLeagueStandings';
import { buildStandingsHistory } from '@/server/leagues/standingsHistory';
import type { League, LeagueMember } from '@/types/leagues';

import { LeagueStandingsPanel } from './LeagueStandingsPanel';
import { LIVE_SCORING_REFRESH_MS } from './useLiveRefresh';

const league = {
  id: 'league-1',
  name: 'Test League',
  code: 'ABCD2345',
  type: 'private',
  ownerId: 'user-1',
  maxTeams: 4,
  timeZone: 'Australia/Melbourne',
} as League;
const members = [{ id: 'you', managerName: 'Robbo A' }] as LeagueMember[];

function team(memberId: string, teamName: string, wins: number, losses: number) {
  return {
    memberId,
    teamName,
    teamLogoUrl: null,
    wins,
    losses,
    draws: 0,
    categoryWins: wins * 6 + losses * 3,
    categoryLosses: wins * 3 + losses * 6,
    categoryDraws: 0,
    draftSlot: null,
  };
}

function game(round: number, home: string, away: string, homeWins: number, awayWins: number) {
  return {
    round,
    phase: 'REGULAR' as const,
    status: 'FINAL' as const,
    homeMemberId: home,
    awayMemberId: away,
    byeMemberId: null,
    homeCategoryWins: homeWins,
    awayCategoryWins: awayWins,
    drawnCategories: 9 - homeWins - awayWins,
    winnerMemberId: homeWins > awayWins ? home : away,
  };
}

const history = buildStandingsHistory({
  // Ladder after two rounds: Alpha 2-0, You 1-1, Gamma 1-1, Delta 0-2.
  ladder: [
    team('alpha', 'Alpha FC', 2, 0),
    team('you', 'Robbo Rockers', 1, 1),
    team('gamma', 'Gamma United', 1, 1),
    team('delta', 'Delta Dogs', 0, 2),
  ],
  matchups: [
    game(1, 'alpha', 'you', 6, 3),
    game(1, 'gamma', 'delta', 5, 4),
    game(2, 'you', 'delta', 7, 2),
    game(2, 'alpha', 'gamma', 5, 4),
    { ...game(3, 'you', 'gamma', 2, 1), status: 'LIVE' as const, winnerMemberId: null },
    { ...game(3, 'alpha', 'delta', 1, 1), status: 'LIVE' as const, winnerMemberId: null },
  ],
  finalsTeams: 2,
  scoringMode: 'H2H_MOST_CATEGORIES',
  categoryCount: 9,
});

function respond() {
  return Promise.resolve({
    ok: true,
    json: async () => ({
      success: true,
      data: { ...history, regularSeasonRounds: 11, viewerMemberId: 'you' },
    }),
  });
}

/** The panel with the standings the league page reads for it, here always from the API. */
function Standings(props: { league: League; members: LeagueMember[]; currentUserId: string }) {
  const standings = useLeagueStandings({
    leagueId: props.league.id,
    currentUserId: props.currentUserId,
    initialStandings: null,
  });
  return <LeagueStandingsPanel {...props} standings={standings} />;
}

// jsdom ignores the classes that show one of these at a time: the table from md up, the list below it.
async function ladderTable() {
  return within(await screen.findByRole('region', { name: 'League ladder table' }));
}
function phoneLadder() {
  return within(screen.getByRole('list', { name: 'League ladder' }));
}

// jsdom has no layout, so it leaves scrollIntoView out.
const scrollIntoViewMock = vi.fn();
const originalScrollIntoView = Element.prototype.scrollIntoView;

describe('LeagueStandingsPanel', () => {
  afterAll(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });
  beforeEach(() => {
    window.history.replaceState(null, '', '/leagues/league-1?tab=standings');
    Element.prototype.scrollIntoView = scrollIntoViewMock;
    scrollIntoViewMock.mockReset();
    authenticatedFetchMock.mockReset();
    authenticatedFetchMock.mockImplementation(respond);
  });

  it('offers another go when standings do not load', async () => {
    authenticatedFetchMock.mockReset();
    authenticatedFetchMock.mockRejectedValueOnce(new Error('No connection.'));
    authenticatedFetchMock.mockImplementation(respond);
    render(<Standings league={league} members={members} currentUserId="user-1" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('No connection.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'League ladder table' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows one line per team, your row, and the finals line', async () => {
    render(<Standings league={league} members={members} currentUserId="user-1" />);

    const table = await ladderTable();
    expect(authenticatedFetchMock).toHaveBeenCalledWith(
      '/api/leagues/league-1/standings',
      {},
      'user-1'
    );
    expect(table.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      expect.stringMatching(/^#/),
      'Team',
      'W–L–D',
      expect.stringMatching(/^Win %/),
      expect.stringMatching(/^GB/),
      expect.stringMatching(/^Categories/),
      expect.stringMatching(/^Streak/),
      expect.stringMatching(/^Finals/),
    ]);
    const yourRow = table.getByRole('row', { name: '2. Robbo Rockers (your team)' });
    expect(yourRow).toHaveClass('ground-sun');
    expect(within(yourRow).getByText('1–1')).toBeInTheDocument();
    expect(within(yourRow).getByText(/^(\d+%|In|Out|>99%|<1%)$/)).toBeInTheDocument();
    // The line sits under second place, the last finals spot, and the footer says what it is.
    expect(yourRow).toHaveClass('border-b-(--brand-cobalt)');
    expect(table.getByRole('row', { name: '1. Alpha FC' })).not.toHaveClass(
      'border-b-(--brand-cobalt)'
    );
    expect(screen.getByText(/Top 2 play finals/)).toBeInTheDocument();
  });

  it("puts the round's other games beside the ladder, and nowhere else", async () => {
    render(<Standings league={league} members={members} currentUserId="user-1" />);
    await ladderTable();

    const games = within(screen.getByRole('region', { name: 'Around the league' }));
    expect(games.getByText('Live')).toBeInTheDocument();
    expect(games.getByText('Alpha FC')).toBeInTheDocument();
    expect(games.getByText('Delta Dogs')).toBeInTheDocument();
    // Your own game is in the league header.
    expect(games.queryByText('Robbo Rockers')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Race' }));
    expect(screen.queryByRole('region', { name: 'Around the league' })).not.toBeInTheDocument();
  });

  it('keeps a blank place for every team still to join', async () => {
    const filling = buildStandingsHistory({
      ladder: [team('you', 'Robbo Rockers', 0, 0)],
      matchups: [],
      finalsTeams: 1,
      scoringMode: 'H2H_MOST_CATEGORIES',
      categoryCount: 9,
    });
    authenticatedFetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          ...filling,
          finalsTeams: 2,
          openSpots: [{ teamName: 'Imported FC' }, { teamName: null }, { teamName: null }],
          regularSeasonRounds: 11,
          viewerMemberId: 'you',
        },
      }),
    });
    render(<Standings league={league} members={members} currentUserId="user-1" />);

    const table = within(
      await screen.findByRole('table', { name: 'League ladder before the first round' })
    );
    const yours = table.getByRole('row', { name: '1. Robbo Rockers (your team)' });
    expect(within(yours).getByText('Robbo A')).toBeInTheDocument();
    expect(within(yours).getByRole('link', { name: 'Robbo Rockers' })).toHaveAttribute(
      'href',
      '/leagues/league-1/teams/you'
    );
    const imported = table.getByRole('row', { name: /^2 Imported FC Not claimed yet/ });
    expect(imported).toHaveClass('border-b-(--brand-cobalt)');
    expect(table.getByRole('row', { name: /^3 Open spot/ })).not.toHaveClass(
      'border-b-(--brand-cobalt)'
    );
    expect(table.getByRole('row', { name: /^4 Open spot/ })).toBeInTheDocument();
    expect(table.getAllByRole('row')).toHaveLength(5);

    expect(screen.getByRole('heading', { name: '3 places left' })).toBeInTheDocument();
    expect(screen.getByText('ABCD2345')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share invite' })).toBeInTheDocument();
  });

  it('shows round one opponents, and no invite, once the league is full', async () => {
    const full = buildStandingsHistory({
      ladder: [team('you', 'Robbo Rockers', 0, 0), team('alpha', 'Alpha FC', 0, 0)],
      matchups: [
        { ...game(1, 'you', 'alpha', 0, 0), status: 'SCHEDULED' as const, winnerMemberId: null },
      ],
      finalsTeams: 2,
      scoringMode: 'H2H_MOST_CATEGORIES',
      categoryCount: 9,
    });
    authenticatedFetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { ...full, openSpots: [], regularSeasonRounds: 11, viewerMemberId: 'you' },
      }),
    });
    render(<Standings league={league} members={members} currentUserId="user-1" />);

    const yours = await screen.findByRole('row', { name: '1. Robbo Rockers (your team)' });
    expect(screen.getByRole('columnheader', { name: 'Round 1' })).toBeInTheDocument();
    expect(within(yours).getByText('v Alpha FC')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Share invite' })).not.toBeInTheDocument();
  });

  it('says Bye in round one for the team that has one, even when it is listed first', async () => {
    const scheduled = { status: 'SCHEDULED' as const, winnerMemberId: null };
    const odd = buildStandingsHistory({
      ladder: [
        team('you', 'Robbo Rockers', 0, 0),
        team('alpha', 'Alpha FC', 0, 0),
        team('beta', 'Beta FC', 0, 0),
      ],
      matchups: [
        { ...game(1, 'alpha', 'beta', 0, 0), ...scheduled },
        {
          ...game(1, 'you', 'you', 0, 0),
          ...scheduled,
          homeMemberId: null,
          awayMemberId: null,
          byeMemberId: 'you',
        },
        { ...game(2, 'you', 'alpha', 0, 0), ...scheduled },
      ],
      finalsTeams: 2,
      scoringMode: 'H2H_MOST_CATEGORIES',
      categoryCount: 9,
    });
    authenticatedFetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { ...odd, openSpots: [], regularSeasonRounds: 11, viewerMemberId: 'you' },
      }),
    });
    render(<Standings league={league} members={members} currentUserId="user-1" />);

    const yours = await screen.findByRole('row', { name: '1. Robbo Rockers (your team)' });
    expect(screen.getByRole('columnheader', { name: 'Round 1' })).toBeInTheDocument();
    expect(within(yours).getByText('Bye')).toBeInTheDocument();
    expect(screen.getByText('v Beta FC')).toBeInTheDocument();
  });

  it('sorts by a column and hides the finals line while sorted', async () => {
    render(<Standings league={league} members={members} currentUserId="user-1" />);
    const table = await ladderTable();
    const second = table.getByRole('row', { name: '2. Robbo Rockers (your team)' });
    expect(second).toHaveClass('border-b-(--brand-cobalt)');

    fireEvent.click(screen.getByRole('button', { name: /GB\s*, sort by games back/ }));
    const header = screen.getByRole('columnheader', { name: /GB/ });
    expect(header).toHaveAttribute('aria-sort', 'ascending');
    expect(second).not.toHaveClass('border-b-(--brand-cobalt)');

    fireEvent.click(screen.getByRole('button', { name: /GB\s*, sort by games back/ }));
    expect(header).toHaveAttribute('aria-sort', 'descending');
    const rows = screen.getAllByRole('row').filter((row) => row.getAttribute('aria-label'));
    expect(rows[0]).toHaveAccessibleName('4. Delta Dogs');
  });

  it('keeps the view and sort in the address, and Back returns to the last view', async () => {
    window.history.replaceState(null, '', '/leagues/league-1?tab=standings&sort=-gamesBack');
    render(<Standings league={league} members={members} currentUserId="user-1" />);
    await ladderTable();
    expect(screen.getByRole('columnheader', { name: /GB/ })).toHaveAttribute(
      'aria-sort',
      'descending'
    );
    const entries = window.history.length;
    fireEvent.click(screen.getByRole('button', { name: /Streak\s*, sort by streak/ }));
    expect(window.location.search).toBe('?tab=standings&sort=streak');
    expect(window.history.length).toBe(entries);

    fireEvent.click(screen.getByRole('tab', { name: 'Results' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Finals' }));
    expect(window.location.search).toBe('?tab=standings&sort=streak&view=finals');

    act(() => window.history.back());
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Results' })).toHaveAttribute('aria-selected', 'true')
    );
  });

  it('refreshes every minute while a round is live, keeping the ladder if a refresh fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    try {
      render(<Standings league={league} members={members} currentUserId="user-1" />);
      await ladderTable();
      await waitFor(() =>
        expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), LIVE_SCORING_REFRESH_MS)
      );
      authenticatedFetchMock.mockRejectedValueOnce(new Error('offline'));
      await act(async () => vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS));
      expect(authenticatedFetchMock).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByRole('region', { name: 'League ladder table' })).toBeInTheDocument();

      // The round ends: the next answer shows it, and nothing is asked for after that.
      authenticatedFetchMock.mockImplementation(async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: { ...history, liveRound: null, regularSeasonRounds: 11, viewerMemberId: 'you' },
        }),
      }));
      await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
      expect(screen.queryByText('Live')).not.toBeInTheDocument();
      await act(async () => vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS * 2));
      expect(authenticatedFetchMock).toHaveBeenCalledTimes(3);
    } finally {
      setIntervalSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it('expands a team to show its results, linking your matches to the Match Centre', async () => {
    render(<Standings league={league} members={members} currentUserId="user-1" />);
    const table = await ladderTable();
    const toggle = table.getByRole('button', { name: /Delta Dogs/ });

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    // Delta v you in round 2 involves you, so it links; round 1 does not.
    expect(
      table.getByRole('link', { name: /lost 2–7 v Robbo Rockers\s*, open in Match Centre/ })
    ).toHaveAttribute('href', '/leagues/league-1?tab=matchups&round=2');
    expect(table.getByText('lost 4–5 v Gamma United')).toBeInTheDocument();
    expect(table.getByRole('link', { name: 'View Delta Dogs roster' })).toBeInTheDocument();
  });

  it('lists the ladder on a phone with whole names, and opens the other columns in the row', async () => {
    render(<Standings league={league} members={members} currentUserId="user-1" />);
    await ladderTable();
    const list = phoneLadder();

    const rows = list.getAllByRole('button');
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/^1.*Alpha FC2–0/),
      expect.stringMatching(/^2.*Robbo Rockers \(your team\)1–1/),
      expect.stringMatching(/^3.*Gamma United1–1/),
      expect.stringMatching(/^4.*Delta Dogs0–2/),
    ]);
    expect(rows[1]).toHaveClass('ground-sun');
    expect(list.getByText('Alpha FC')).not.toHaveClass('truncate');

    fireEvent.click(rows[1]!);
    expect(rows[1]).toHaveAttribute('aria-expanded', 'true');
    const terms = list.getAllByRole('term').map((term) => term.textContent);
    expect(terms).toEqual(['Win %', 'Games back', 'Categories', 'Streak', 'Last 5']);
    expect(list.getByRole('img', { name: 'Last 2: L W' })).toBeInTheDocument();
    expect(list.getByRole('link', { name: 'View Robbo Rockers roster' })).toBeInTheDocument();
    expect(document.getElementById(rows[1]!.getAttribute('aria-controls')!)).toBeInTheDocument();
  });

  it('shows the race to finals on a wins scale, with a readout per team', async () => {
    render(<Standings league={league} members={members} currentUserId="user-1" />);
    await ladderTable();

    fireEvent.click(screen.getByRole('tab', { name: 'Race' }));

    expect(screen.getByRole('heading', { name: 'Race to finals' })).toBeInTheDocument();
    const you = screen.getByRole('button', { name: /Robbo Rockers \(your team\), 1 win/ });
    expect(you).toHaveAttribute('aria-pressed', 'true');
    expect(you).toHaveAccessibleName(/finals chance (\d+%|In|Out|>99%|<1%)$/);
    expect(
      screen.getByText(/chance of finals|finals place clinched|out of the finals race/, {
        selector: 'p[aria-live] span',
      })
    ).toBeInTheDocument();

    const delta = screen.getByRole('button', { name: /Delta Dogs, 0 wins/ });
    fireEvent.click(delta);
    expect(delta).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Delta Dogs/, { selector: 'p[aria-live] span' })).toBeInTheDocument();
    expect(screen.queryByText(/behind 2nd|in the finals places/)).not.toBeInTheDocument();
  });

  it('shows every result in the results grid with a readout', async () => {
    render(<Standings league={league} members={members} currentUserId="user-1" />);
    await ladderTable();

    fireEvent.click(screen.getByRole('tab', { name: 'Results' }));

    const cell = screen.getByRole('link', {
      name: 'Round 1: Gamma United won 5–4 v Delta Dogs',
    });
    fireEvent.focus(cell);
    expect(
      screen.getByText('Round 1: Gamma United won 5–4 v Delta Dogs', { selector: 'p' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Round 1: Robbo Rockers lost 3–6 v Alpha FC' })
    ).toHaveAttribute('href', '/leagues/league-1?tab=matchups&round=1');
  });

  it('shows projected finals qualifiers before finals start and the bracket + Premier once finals are played', async () => {
    render(<Standings league={league} members={members} currentUserId="user-1" />);
    await ladderTable();

    fireEvent.click(screen.getByRole('tab', { name: 'Finals' }));
    expect(
      screen.getByRole('heading', { name: 'Projected top 2 finals qualifiers' })
    ).toBeInTheDocument();
    expect(screen.getByText('#1 Alpha FC')).toBeInTheDocument();
    expect(screen.getByText('#2 Robbo Rockers')).toBeInTheDocument();

    authenticatedFetchMock.mockImplementationOnce(() =>
      Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            ...history,
            regularSeasonRounds: 11,
            viewerMemberId: 'you',
            champion: { outcome: 'GRAND_FINAL_WINNER', memberId: 'alpha' },
            finalsMatchups: [
              {
                id: 'gf-1',
                round: 12,
                bracketKey: 'GF',
                status: 'FINAL',
                homeMemberId: 'alpha',
                awayMemberId: 'you',
                homeTeamName: 'Alpha FC',
                awayTeamName: 'Robbo Rockers',
                homeCategoryWins: 5,
                awayCategoryWins: 4,
                drawnCategories: 0,
                winnerMemberId: 'alpha',
              },
            ],
          },
        }),
      })
    );

    render(
      <Standings league={{ ...league, id: 'league-2' }} members={members} currentUserId="user-1" />
    );
    const finalsTabs = await screen.findAllByRole('tab', { name: 'Finals' });
    fireEvent.click(finalsTabs[1]!);

    expect(screen.getByText('League Premier')).toBeInTheDocument();
    expect(screen.getByText('Grand Final')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open round' })).toHaveAttribute(
      'href',
      '/leagues/league-2?tab=matchups&round=12'
    );
  });

  describe('past seasons', () => {
    const live = { ...history, regularSeasonRounds: 11, viewerMemberId: 'you' };
    const reply = (data: unknown) => ({ ok: true, json: async () => ({ success: true, data }) });

    it('has no Past seasons tab in a first season', async () => {
      render(<Standings league={league} members={members} currentUserId="user-1" />);
      await ladderTable();

      expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
        'Ladder',
        'Race',
        'Results',
        'Finals',
      ]);
      expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);
    });

    it('opens Past seasons by keyboard and loads it only then, even with no current teams', async () => {
      authenticatedFetchMock.mockImplementation(async (url: string) =>
        reply(
          url.endsWith('/seasons')
            ? {
                seasons: [{ seasonId: 's-2026', label: '2026 season', result: null }],
                teams: {},
                viewerMemberId: 'you',
              }
            : { ...live, teams: [], hasPastSeasons: true }
        )
      );
      render(<Standings league={league} members={members} currentUserId="user-1" />);
      const ladder = await screen.findByRole('tab', { name: 'Ladder' });
      const past = await screen.findByRole('tab', { name: 'Past seasons' });
      expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);

      fireEvent.keyDown(ladder, { key: 'ArrowLeft' });

      expect(past).toHaveFocus();
      expect(past).toHaveAttribute('aria-selected', 'true');
      expect(past).toHaveClass('min-h-12');
      expect(await screen.findByRole('heading', { name: '2026 season' })).toBeInTheDocument();
      expect(authenticatedFetchMock).toHaveBeenLastCalledWith(
        '/api/leagues/league-1/seasons',
        {},
        'user-1'
      );
      fireEvent.keyDown(past, { key: 'ArrowRight' });
      expect(ladder).toHaveFocus();
    });

    it('scrolls a tab into view when it is focused or tapped', async () => {
      authenticatedFetchMock.mockResolvedValue(reply({ ...live, hasPastSeasons: true }));
      render(<Standings league={league} members={members} currentUserId="user-1" />);
      const past = await screen.findByRole('tab', { name: 'Past seasons' });
      expect(scrollIntoViewMock).not.toHaveBeenCalled();

      fireEvent.keyDown(screen.getByRole('tab', { name: 'Ladder' }), { key: 'End' });
      expect(scrollIntoViewMock.mock.contexts).toEqual([past]);

      const finals = screen.getByRole('tab', { name: 'Finals' });
      fireEvent.click(finals);
      expect(scrollIntoViewMock.mock.contexts).toEqual([past, finals]);
      expect(scrollIntoViewMock).toHaveBeenLastCalledWith({ block: 'nearest', inline: 'nearest' });
    });

    it('goes back to the ladder in a league with no past seasons', async () => {
      authenticatedFetchMock.mockImplementation(async (url: string) =>
        reply(
          url.endsWith('/seasons')
            ? { seasons: [], teams: {}, viewerMemberId: 'you' }
            : { ...live, hasPastSeasons: url.includes('league-1') }
        )
      );
      const { rerender } = render(
        <Standings league={league} members={members} currentUserId="user-1" />
      );
      fireEvent.click(await screen.findByRole('tab', { name: 'Past seasons' }));

      rerender(
        <Standings
          league={{ ...league, id: 'league-2' }}
          members={members}
          currentUserId="user-1"
        />
      );

      expect((await ladderTable()).getByText('Alpha FC')).toBeInTheDocument();
      expect(screen.queryByRole('tab', { name: 'Past seasons' })).not.toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Ladder' })).toHaveAttribute('aria-selected', 'true');
    });
  });
});
