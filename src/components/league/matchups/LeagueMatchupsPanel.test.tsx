import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: authenticatedFetchMock }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { LeagueMatchupsPanel } from './LeagueMatchupsPanel';
import { LIVE_SCORING_REFRESH_MS } from './useLiveRefresh';

type Status = 'SCHEDULED' | 'LIVE' | 'FINAL';

function respond(status: Status, roundStartsAt?: string) {
  return () =>
    Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          round: 3,
          availableRounds: [3],
          roundContext: roundStartsAt ? { startsAt: roundStartsAt } : null,
          matchups: [
            {
              id: 'm1',
              round: 3,
              status,
              homeMember: { id: 'h', teamName: 'Ball Magnets', players: [] },
              awayMember: { id: 'a', teamName: 'Hard Ball Gets', players: [] },
              homeCategoryWins: 1,
              awayCategoryWins: 1,
              drawnCategories: 1,
              categoryRows: [
                row('goals', 'Goals', 'G', 14, 11, 'home'),
                row('tackles', 'Tackles', 'T', 68, 74, 'away'),
                row('intercepts', 'Intercepts', 'ITC', 58, 58, 'draw'),
                row('clangers', 'Clangers', 'CL', 40, 44, 'home', 'LOW_WINS'),
              ],
            },
          ],
        },
      }),
    });
}

function row(
  category: string,
  label: string,
  shortLabel: string,
  homeValue: number,
  awayValue: number,
  winner: 'home' | 'away' | 'draw',
  direction: 'HIGH_WINS' | 'LOW_WINS' = 'HIGH_WINS'
) {
  return { category, label, shortLabel, homeValue, awayValue, direction, winner };
}

async function totalsTable() {
  return within(await screen.findByRole('table', { name: /totals by scoring category/i }));
}

// The table appears at commit, but polling starts in a passive effect that React runs on a later
// real task (RTL turns the act environment off inside findBy/waitFor). Advancing the fake clock
// before that effect runs would skip the first tick, so wait until polling is installed.
async function livePollingStarted(setIntervalSpy: ReturnType<typeof vi.spyOn>) {
  await waitFor(() =>
    expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), LIVE_SCORING_REFRESH_MS)
  );
}

beforeEach(() => window.history.replaceState(null, '', '/'));

describe('LeagueMatchupsPanel failed load', () => {
  it('shows the round sent with the page, and asks only for another one', async () => {
    const { data } = await (await respond('FINAL')()).json();
    authenticatedFetchMock.mockImplementation(respond('FINAL'));
    render(
      <LeagueMatchupsPanel
        leagueId="league-1"
        currentUserId="user-1"
        initialData={{ ...data, availableRounds: [2, 3] } as never}
      />
    );

    expect(screen.queryByText('Loading matchups…')).not.toBeInTheDocument();
    expect(screen.getAllByText('Ball Magnets').length).toBeGreaterThan(0);
    expect(authenticatedFetchMock).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('combobox', { name: 'Round' }), { target: { value: '2' } });
    await waitFor(() =>
      expect(authenticatedFetchMock.mock.lastCall?.[0]).toBe(
        '/api/leagues/league-1/matchups?round=2'
      )
    );
    window.history.replaceState(null, '', '/');
  });

  it('says so in plain words when the reply has no body', async () => {
    authenticatedFetchMock.mockReset().mockResolvedValue(new Response(null, { status: 500 }));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    expect(
      await screen.findByText('Matchups did not load. Try again in a few minutes.')
    ).toBeInTheDocument();
  });
});

describe('LeagueMatchupsPanel category totals', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it('states each category result in text, not colour alone', async () => {
    authenticatedFetchMock.mockImplementation(respond('LIVE'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    const table = await totalsTable();
    const homeRow = table.getByRole('row', { name: /Ball Magnets/ });
    const awayRow = table.getByRole('row', { name: /Hard Ball Gets/ });

    expect(within(homeRow).getByText('Goals won')).toBeInTheDocument();
    expect(within(homeRow).getByText('Tackles lost')).toBeInTheDocument();
    expect(within(homeRow).getByText('Intercepts drawn')).toBeInTheDocument();
    expect(within(awayRow).getByText('Goals lost')).toBeInTheDocument();
    expect(within(awayRow).getByText('Tackles won')).toBeInTheDocument();
  });

  it('names each abbreviated category header in full', async () => {
    authenticatedFetchMock.mockImplementation(respond('FINAL'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    const table = await totalsTable();
    expect(table.getByTitle('Intercepts')).toHaveTextContent('ITC');
  });

  it('sets the score column as a table number, right-aligned with its header', async () => {
    authenticatedFetchMock.mockImplementation(respond('FINAL'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    const table = await totalsTable();
    expect(table.getByRole('columnheader', { name: 'Score' })).toHaveClass('text-right');
    const homeRow = table.getByRole('row', { name: /Ball Magnets/ });
    const score = within(homeRow).getAllByRole('cell').at(-1)!;
    expect(score).toHaveClass('text-right', 'font-sans');
    expect(score).not.toHaveClass('font-display');
  });

  it('marks a category the lower total wins, and only that one', async () => {
    authenticatedFetchMock.mockImplementation(respond('LIVE'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    const table = await totalsTable();
    expect(table.getByRole('columnheader', { name: /^CL.*lower wins/i })).toBeInTheDocument();
    expect(table.getByRole('columnheader', { name: /^G$/ })).toBeInTheDocument();
    expect(table.getAllByText(/lower wins/i)).toHaveLength(1);
  });

  it('asks for a lineup before a matchup with no players, and not once it is final', async () => {
    authenticatedFetchMock.mockImplementation(respond('SCHEDULED'));
    const { unmount } = render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);
    expect(await screen.findByText('Set your lineup')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open My Team' })).toHaveAttribute(
      'href',
      '/leagues/l?tab=lineup&round=3'
    );
    unmount();

    authenticatedFetchMock.mockImplementation(respond('FINAL'));
    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);
    expect(
      await screen.findByText('No players were recorded for this matchup.')
    ).toBeInTheDocument();
    expect(screen.queryByText('Set your lineup')).not.toBeInTheDocument();
  });

  it('shows no result before the matchup starts', async () => {
    authenticatedFetchMock.mockImplementation(respond('SCHEDULED'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    const table = await totalsTable();
    expect(table.queryByText(/ (won|lost|drawn)$/)).not.toBeInTheDocument();
  });

  it('labels live totals as provisional until the round is final', async () => {
    const live = respond('LIVE');
    authenticatedFetchMock.mockImplementation(async () => {
      const response = await live();
      const body = await response.json();
      (body.data.matchups[0] as Record<string, unknown>).provisional = true;
      return { ok: true, json: async () => body };
    });
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    expect(await screen.findByText('Live · provisional')).toBeInTheDocument();
  });

  it('shows the start time in the league timezone, labelled', async () => {
    const scheduled = respond('SCHEDULED');
    authenticatedFetchMock.mockImplementation(async () => {
      const response = await scheduled();
      const body = await response.json();
      (body.data.matchups[0] as Record<string, unknown>).startsAt = '2026-10-03T09:30:00.000Z';
      return { ok: true, json: async () => body };
    });
    render(
      <LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" timeZone="Australia/Perth" />
    );

    expect(await screen.findByText(/^Starts Sat,? 3 Oct,? 5:30\spm AWST$/)).toBeInTheDocument();
  });
});

function respondEmpty(canManage: boolean) {
  return () =>
    Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: { round: 1, availableRounds: [], matchups: [], permissions: { canManage } },
      }),
    });
}

describe('LeagueMatchupsPanel before any fixtures exist', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it('shows the nine-category preview and lets a commissioner open league settings', async () => {
    authenticatedFetchMock.mockImplementation(respondEmpty(true));
    const onOpenSettings = vi.fn();
    render(
      <LeagueMatchupsPanel
        leagueId="league-1"
        currentUserId="user-1"
        categories={['goals', 'tackles', 'inside50s']}
        onOpenSettings={onOpenSettings}
      />
    );

    expect(
      await screen.findByRole('table', { name: /preview of your weekly matchup, no fixtures yet/i })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /open league settings/i }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('does not offer league settings to someone who cannot manage the league', async () => {
    authenticatedFetchMock.mockImplementation(respondEmpty(false));
    render(
      <LeagueMatchupsPanel
        leagueId="league-1"
        currentUserId="user-1"
        categories={['goals']}
        onOpenSettings={vi.fn()}
      />
    );

    await screen.findByRole('table', { name: /preview of your weekly matchup/i });
    expect(screen.queryByRole('button', { name: /open league settings/i })).not.toBeInTheDocument();
  });

  it('announces loading as a status while matchups are fetched', () => {
    authenticatedFetchMock.mockImplementation(() => new Promise(() => {}));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    expect(screen.getByRole('status')).toHaveTextContent(/loading matchups/i);
  });
});

describe('LeagueMatchupsPanel live refresh', () => {
  let visibility: DocumentVisibilityState = 'visible';

  beforeEach(() => {
    authenticatedFetchMock.mockReset();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  it('refreshes the scores while a matchup is live, without blanking the page', async () => {
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    authenticatedFetchMock.mockImplementation(respond('LIVE'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);
    await totalsTable();
    await livePollingStarted(setIntervalSpy);
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);

    authenticatedFetchMock.mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS);
    });

    expect(authenticatedFetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/loading matchups/i)).not.toBeInTheDocument();
    expect(screen.getByRole('table', { name: /totals by scoring category/i })).toBeInTheDocument();
  });

  it('says the numbers are live', async () => {
    authenticatedFetchMock.mockImplementation(async () => {
      const response = await respond('LIVE')();
      const { data } = await response.json();
      const live = { ...data, liveStats: true, statsUpdatedAt: '2027-03-17T09:05:00.000Z' };
      return { ok: true, json: async () => ({ success: true, data: live }) };
    });
    render(
      <LeagueMatchupsPanel
        leagueId="league-1"
        currentUserId="user-1"
        timeZone="Australia/Melbourne"
      />
    );
    expect(await screen.findByText(/^Live stats from .*8:05\s?pm.*$/)).toBeInTheDocument();
  });

  it('says how old the scores are when a refresh fails, and clears it once one works', async () => {
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    authenticatedFetchMock.mockImplementation(respond('LIVE'));
    render(
      <LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" timeZone="Australia/Perth" />
    );
    await totalsTable();
    await livePollingStarted(setIntervalSpy);
    expect(screen.queryByText(/couldn’t refresh the scores/i)).not.toBeInTheDocument();

    authenticatedFetchMock.mockImplementation(() => Promise.reject(new Error('offline')));
    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS);
    });

    const notice = await screen.findByText(/couldn’t refresh the scores/i);
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveTextContent(/These are from \d{1,2}:\d{2}\s?[ap]m AWST\. Trying again/i);
    expect(screen.getByRole('table', { name: /totals by scoring category/i })).toBeInTheDocument();

    authenticatedFetchMock.mockImplementation(respond('LIVE'));
    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS);
    });
    await waitFor(() =>
      expect(screen.queryByText(/couldn’t refresh the scores/i)).not.toBeInTheDocument()
    );
  });

  it('pauses while the tab is hidden and catches up when it is shown again', async () => {
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    authenticatedFetchMock.mockImplementation(respond('LIVE'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);
    await totalsTable();
    await livePollingStarted(setIntervalSpy);

    visibility = 'hidden';
    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS * 3);
    });
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);

    visibility = 'visible';
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(authenticatedFetchMock).toHaveBeenCalledTimes(2));
  });

  it('starts refreshing by itself once the round starts, and asks for nothing before', async () => {
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    const startsAt = new Date(Date.now() + LIVE_SCORING_REFRESH_MS * 2.5).toISOString();
    authenticatedFetchMock.mockImplementation(respond('SCHEDULED', startsAt));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);
    await waitFor(() => expect(authenticatedFetchMock).toHaveBeenCalledTimes(1));
    await livePollingStarted(setIntervalSpy);

    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS * 2);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);

    authenticatedFetchMock.mockImplementation(respond('LIVE', startsAt));
    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS);
    });
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(2);
    expect(await totalsTable()).toBeTruthy();

    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS);
    });
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(3);
  });

  it('does not poll when no matchup is live', async () => {
    authenticatedFetchMock.mockImplementation(respond('FINAL'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);
    await totalsTable();

    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS * 2);
    });
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('LeagueMatchupsPanel in a No Losers league (#1296)', () => {
  const player = (
    playerId: string,
    name: string,
    noLosers: unknown,
    goals: number,
    rawGoals?: number
  ) => ({
    playerId,
    name,
    position: 'MID',
    slot: 'MID',
    slotIndex: 0,
    total: goals,
    hasStats: true,
    noLosers,
    categories: [
      {
        category: 'goals',
        shortLabel: 'G',
        value: goals,
        ...(rawGoals === undefined ? {} : { rawValue: rawGoals }),
      },
    ],
  });

  beforeEach(() => {
    authenticatedFetchMock.mockReset();
    authenticatedFetchMock.mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            round: 3,
            availableRounds: [3],
            noLosersRound: {
              games: [
                {
                  matchUid: '2025-R3-GEE-HAW',
                  homeClub: 'Geelong',
                  awayClub: 'Hawthorn',
                  homePoints: 90,
                  awayPoints: 70,
                  state: 'FINAL',
                  startsAt: null,
                },
                {
                  matchUid: '2025-R3-SYD-CAR',
                  homeClub: 'Sydney',
                  awayClub: 'Carlton',
                  homePoints: null,
                  awayPoints: null,
                  state: 'RESULT_PENDING',
                  startsAt: null,
                },
              ],
            },
            matchups: [
              {
                id: 'm1',
                round: 3,
                status: 'LIVE',
                provisional: true,
                waitingOnResults: ['Waiting on the result of Sydney v Carlton'],
                noLosersClubCounts: [
                  { club: 'Geelong', home: 1, away: 0 },
                  { club: 'Hawthorn', home: 1, away: 2 },
                ],
                homeMember: {
                  id: 'h',
                  teamName: 'Ball Magnets',
                  players: [
                    player(
                      'p1',
                      'Zeroed Zac',
                      { status: 'COUNTED', clubResult: 'LOSS', margin: -20, multiplier: 0 },
                      0,
                      3
                    ),
                    player(
                      'p2',
                      'Half Hal',
                      { status: 'COUNTED', clubResult: 'LOSS', margin: -4, multiplier: 0.5 },
                      1.5,
                      3
                    ),
                    player('p3', 'Pending Pat', { status: 'RESULT_PENDING' }, 2),
                    player(
                      'p4',
                      'Winner Will',
                      { status: 'COUNTED', clubResult: 'WIN', margin: 20, multiplier: 1 },
                      1
                    ),
                  ],
                },
                awayMember: { id: 'a', teamName: 'Hard Ball Gets', players: [] },
                homeCategoryWins: 1,
                awayCategoryWins: 0,
                drawnCategories: 0,
                categoryRows: [row('goals', 'Goals', 'G', 4.5, 2, 'home')],
              },
            ],
          },
        }),
      })
    );
  });

  it('marks each player row with its club result in words, with the raw line kept', async () => {
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);
    const box = within(await screen.findByRole('table', { name: 'Ball Magnets box score' }));

    const zeroed = within(box.getByRole('row', { name: /Zeroed Zac/ }));
    expect(zeroed.getByText('Zeroed: lost by 20')).toBeInTheDocument();
    expect(zeroed.getByText('Zeroed: club lost by 20, not counted')).toBeInTheDocument();
    expect(zeroed.getByText('3').tagName).toBe('S');
    expect(zeroed.getByText(', raw 3 not counted')).toBeInTheDocument();

    const half = within(box.getByRole('row', { name: /Half Hal/ }));
    expect(half.getByText('Half: lost by 4')).toBeInTheDocument();
    expect(half.getByText('1.5')).toBeInTheDocument();
    expect(half.getByText('of 3')).toBeInTheDocument();

    const pending = within(box.getByRole('row', { name: /Pending Pat/ }));
    expect(pending.getByText('Result pending')).toBeInTheDocument();

    const winner = within(box.getByRole('row', { name: /Winner Will/ }));
    expect(winner.getByText('Won by 20')).toBeInTheDocument();
    expect(winner.queryByText(/^of /)).toBeNull();

    expect(screen.getByText('Live · provisional')).toBeInTheDocument();
    expect(screen.getByText('Waiting on the result of Sydney v Carlton')).toBeInTheDocument();
  });

  it("shows the round's AFL games with each side's counted players per club", async () => {
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);
    const strip = within(await screen.findByRole('region', { name: 'AFL results this round' }));

    expect(strip.getAllByRole('listitem')).toHaveLength(2);
    expect(
      strip.getByText(
        'Geelong 90 v Hawthorn 70. GEE won by 20. Counted players on Geelong: Ball Magnets 1, Hard Ball Gets 0. On Hawthorn: Ball Magnets 1, Hard Ball Gets 2.'
      )
    ).toBeInTheDocument();
    expect(strip.getByText('Result pending')).toBeInTheDocument();
    expect(strip.getByText('Counted players: Ball Magnets · Hard Ball Gets')).toBeInTheDocument();
  });
});

describe('LeagueMatchupsPanel player rows and the league scoreboard', () => {
  const player = (playerId: string, slot: string, goals: number | null, game?: unknown) => ({
    playerId,
    name: `Player ${playerId}`,
    position: 'MID',
    slot,
    slotIndex: 0,
    total: goals ?? 0,
    hasStats: goals !== null,
    club: 'Geelong',
    game,
    categories: [{ category: 'goals', shortLabel: 'G', value: goals }],
  });
  const playing = {
    state: 'IN_PROGRESS',
    opponent: 'Hawthorn',
    points: null,
    opponentPoints: null,
    startsAt: null,
  };
  const won = { ...playing, state: 'FINAL', points: 92, opponentPoints: 71 };
  const summary = (id: string, home: string, away: string, isViewer: boolean) => ({
    id,
    status: 'LIVE',
    isViewer,
    home: { teamName: home, teamLogoUrl: null, categoryWins: 1 },
    away: { teamName: away, teamLogoUrl: null, categoryWins: 0 },
  });
  const payload = (over: Record<string, unknown> = {}, home: unknown[] = []) => ({
    round: 3,
    availableRounds: [3],
    leagueMatchups: [
      summary('m1', 'Ball Magnets', 'Hard Ball Gets', true),
      summary('m2', 'Pie Night', 'Seagull FC', false),
    ],
    matchups: [
      {
        id: 'm1',
        round: 3,
        status: 'LIVE',
        homeMember: { id: 'h', teamName: 'Ball Magnets', players: home },
        awayMember: {
          id: 'a',
          teamName: 'Hard Ball Gets',
          players: [player('a1', 'MID', 2, won), player('a2', 'MID', 1, { state: 'BYE' })],
        },
        homeCategoryWins: 0,
        awayCategoryWins: 1,
        categoryRows: [row('goals', 'Goals', 'G', 0, 3, 'away')],
      },
    ],
    ...over,
  });
  const answer = (data: unknown) => () =>
    Promise.resolve({ ok: true, json: async () => ({ success: true, data }) });
  const boxScore = async (team: string) =>
    within(await screen.findByRole('table', { name: `${team} box score` }));

  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it("shows each player's club, opponent and game, and keeps both teams' rows level", async () => {
    authenticatedFetchMock.mockImplementation(
      answer(payload({}, [player('h1', 'MID', null, playing), player('h2', 'INTERCHANGE', 1, won)]))
    );
    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);

    const home = await boxScore('Ball Magnets');
    const away = await boxScore('Hard Ball Gets');
    expect(home.getByRole('row', { name: /Player h1/ })).toHaveTextContent(/GEEv HAW·Playing–/);
    expect(away.getByRole('row', { name: /Player a1/ })).toHaveTextContent('Won 92–71');
    expect(away.getByRole('row', { name: /Player a2/ })).toHaveTextContent('Bye');
    expect(home.getAllByText('No player')).toHaveLength(1);
    expect(home.getAllByRole('row')).toHaveLength(away.getAllByRole('row').length);
    expect(home.getByText('Doesn’t count towards the total')).toBeInTheDocument();
  });

  it('gives a phone the viewer’s own team first: score, category rows and one team’s players', async () => {
    const data = payload({}, [player('h1', 'MID', null, playing)]);
    data.matchups[0]!.categoryRows = [
      row('goals', 'Goals', 'G', 0, 3, 'away'),
      row('clangers', 'Clangers', 'CL', 4, 6, 'home', 'LOW_WINS'),
    ];
    authenticatedFetchMock.mockImplementation(answer(data));
    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" viewerMemberId="a" />);

    // The viewer is the away team, so theirs is the first column here and the second in the table.
    const categories = within(await screen.findByRole('table', { name: 'Categories' }));
    expect(categories.getAllByRole('columnheader').map((heading) => heading.textContent)).toEqual([
      'Hard Ball Gets',
      'Category',
      'Ball Magnets',
    ]);
    const goals = within(categories.getByRole('row', { name: /Goals/ })).getAllByRole('cell');
    expect(goals[0]).toHaveTextContent(/^3W/);
    expect(goals[1]).toHaveTextContent(/^0L/);
    expect(categories.getByText(/lower wins/i)).toBeInTheDocument();

    const pick = within(screen.getByRole('group', { name: 'Team' }));
    const [mine, theirs] = pick.getAllByRole('button');
    expect(mine).toHaveAccessibleName('Hard Ball Gets');
    expect(mine).toHaveAttribute('aria-pressed', 'true');
    const lines = () =>
      within(pick.getAllByRole('button')[0]!.parentElement!.parentElement!).getAllByRole(
        'listitem'
      );
    expect(lines()[0]).toHaveTextContent(/Player a1/);
    // Every category is named, even one the provider left out.
    expect(
      within(lines()[0]!)
        .getAllByRole('term')
        .map((term) => term.textContent)
    ).toEqual(['G', 'CL']);
    expect(within(lines()[0]!).getAllByRole('definition')[0]).toHaveTextContent('2');

    fireEvent.click(theirs!);
    expect(theirs).toHaveAttribute('aria-pressed', 'true');
    expect(lines()[0]).toHaveTextContent(/Player h1/);
    expect(lines()[0]).toHaveTextContent('Playing');
  });

  it('opens another matchup of the round from the scoreboard', async () => {
    authenticatedFetchMock.mockImplementation(answer(payload()));
    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);

    const mine = await screen.findByRole('button', { name: /Your matchup/ });
    expect(mine).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Pie Night/ }));
    await waitFor(() =>
      expect(authenticatedFetchMock).toHaveBeenLastCalledWith(
        '/api/leagues/l/matchups?round=3&matchup=m2',
        {},
        'u'
      )
    );
  });

  it('keeps the chosen round and matchup in the address, and opens on them', async () => {
    window.history.replaceState(null, '', '/leagues/l?tab=matchups&round=2&matchup=m9');
    authenticatedFetchMock.mockImplementation(answer(payload({ availableRounds: [2, 3] })));
    const { rerender } = render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);
    await screen.findByRole('button', { name: /Pie Night/ });
    expect(authenticatedFetchMock).toHaveBeenLastCalledWith(
      '/api/leagues/l/matchups?round=2&matchup=m9',
      {},
      'u'
    );

    fireEvent.click(screen.getByRole('button', { name: /Pie Night/ }));
    expect(window.location.search).toBe('?tab=matchups&round=3&matchup=m2');
    fireEvent.change(screen.getByRole('combobox', { name: 'Round' }), { target: { value: '2' } });
    expect(window.location.search).toBe('?tab=matchups&round=2');

    // The Matchups tab again, or Back, changes the address under the open panel.
    window.history.replaceState(null, '', '/leagues/l?tab=matchups');
    rerender(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);
    await waitFor(() =>
      expect(authenticatedFetchMock).toHaveBeenLastCalledWith('/api/leagues/l/matchups', {}, 'u')
    );
  });

  it('lets a manager with no matchup follow another one', async () => {
    authenticatedFetchMock.mockImplementation(answer(payload({ matchups: [] })));
    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);

    expect(await screen.findByText(/You have no matchup this round/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pie Night/ })).toBeInTheDocument();
  });

  it('does not refresh a finished round for a coach who had a bye in it', async () => {
    authenticatedFetchMock.mockImplementation(
      answer(
        payload({
          roundContext: { startsAt: '2026-04-01T09:00:00.000Z' },
          leagueMatchups: [{ ...summary('m2', 'Pie Night', 'Seagull FC', false), status: 'FINAL' }],
          matchups: [
            {
              id: 'b1',
              round: 3,
              status: 'SCHEDULED',
              byeMember: { id: 'h', teamName: 'Ball Magnets' },
            },
          ],
        })
      )
    );
    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);
    expect(await screen.findByText('Ball Magnets has a bye')).toBeInTheDocument();
    const loads = authenticatedFetchMock.mock.calls.length;

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(loads);
  });

  it('gives a coach with a bye a way back to it after opening another matchup', async () => {
    const other = summary('m2', 'Pie Night', 'Seagull FC', false);
    const viewerBye = { id: 'b1', teamName: 'Ball Magnets', teamLogoUrl: null };
    const bye = payload({
      leagueMatchups: [other],
      viewerBye,
      matchups: [{ id: 'b1', round: 3, byeMember: { id: 'h', teamName: 'Ball Magnets' } }],
    });
    authenticatedFetchMock.mockImplementation(answer(bye));
    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);
    expect(await screen.findByText('Ball Magnets has a bye')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Your bye/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    authenticatedFetchMock.mockImplementation(
      answer({ ...payload(), leagueMatchups: [other], viewerBye, matchups: [{ id: 'm2' }] })
    );
    fireEvent.click(screen.getByRole('button', { name: /Pie Night/ }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Your bye/ })).toHaveAttribute(
        'aria-pressed',
        'false'
      )
    );

    authenticatedFetchMock.mockImplementation(answer(bye));
    fireEvent.click(screen.getByRole('button', { name: /Your bye/ }));
    expect(await screen.findByText('Ball Magnets has a bye')).toBeInTheDocument();
    expect(authenticatedFetchMock).toHaveBeenLastCalledWith(
      '/api/leagues/l/matchups?round=3',
      {},
      'u'
    );
  });

  it('marks the numbers a refresh changed, and only those', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    const { unmount } = (() => {
      authenticatedFetchMock.mockImplementation(
        answer(payload({}, [player('h1', 'MID', null, playing)]))
      );
      return render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);
    })();
    const table = await boxScore('Ball Magnets');
    expect(screen.queryByText('(changed)')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), LIVE_SCORING_REFRESH_MS)
    );

    authenticatedFetchMock.mockImplementation(answer(payload({}, [player('h1', 'MID', 4, won)])));
    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS);
    });
    expect(await table.findAllByText('(changed)')).toHaveLength(1);
    // The phone list marks it too.
    expect(screen.getAllByText('(changed)')).toHaveLength(2);
    expect(screen.getByText('Shaded numbers changed in the last update.')).toBeInTheDocument();
    unmount();
    setIntervalSpy.mockRestore();
  });

  it('keeps the matchup on screen when another fails to open, and asks again on a second click', async () => {
    authenticatedFetchMock.mockImplementation(answer(payload()));
    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);
    await screen.findByRole('button', { name: /Pie Night/ });

    authenticatedFetchMock.mockRejectedValueOnce(new Error('Scores are down'));
    fireEvent.click(screen.getByRole('button', { name: /Pie Night/ }));
    expect(await screen.findByText('Scores are down')).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Ball Magnets box score' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Your matchup/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    const calls = authenticatedFetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: /Pie Night/ }));
    await waitFor(() => expect(authenticatedFetchMock).toHaveBeenCalledTimes(calls + 1));
    await waitFor(() => expect(screen.queryByText('Scores are down')).not.toBeInTheDocument());
  });

  it('does not let a background refresh overtake a choice still loading', async () => {
    authenticatedFetchMock.mockImplementation(answer(payload()));
    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);
    await screen.findByRole('button', { name: /Pie Night/ });

    authenticatedFetchMock.mockImplementation(() => new Promise(() => {}));
    const calls = authenticatedFetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: /Pie Night/ }));
    expect(await screen.findByText('Loading…')).toBeInTheDocument();
    fireEvent(document, new Event('visibilitychange'));
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(calls + 1);
  });

  it('keeps refreshing the scoreboard for a manager whose own round is not live', async () => {
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    authenticatedFetchMock.mockImplementation(answer(payload({ matchups: [] })));
    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);
    await screen.findByText(/You have no matchup this round/);
    await livePollingStarted(setIntervalSpy);

    const calls = authenticatedFetchMock.mock.calls.length;
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(authenticatedFetchMock).toHaveBeenCalledTimes(calls + 1));
  });

  it('sends a coach to My Team when only the other team has a lineup, and never for that team', async () => {
    const data = payload();
    data.matchups[0]!.status = 'SCHEDULED';
    authenticatedFetchMock.mockImplementation(answer(data));
    const { unmount } = render(
      <LeagueMatchupsPanel leagueId="l" currentUserId="u" viewerMemberId="h" />
    );
    // One in the table for wide screens, one in the phone list; CSS shows one of them.
    const links = await screen.findAllByRole('link', { name: 'Open My Team' });
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute('href', '/leagues/l?tab=lineup&round=3');
    unmount();

    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" viewerMemberId="a" />);
    expect(await screen.findByText('No lineup set for this round.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open My Team' })).not.toBeInTheDocument();
  });

  it("does not ask a manager to set someone else's lineup", async () => {
    const other = payload({
      matchups: [
        {
          id: 'm2',
          round: 3,
          status: 'SCHEDULED',
          homeMember: { id: 'p', teamName: 'Pie Night', players: [] },
          awayMember: { id: 's', teamName: 'Seagull FC', players: [] },
          categoryRows: [],
        },
      ],
    });
    authenticatedFetchMock.mockImplementation(answer(other));
    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);

    expect(await screen.findByText('Neither team has set a lineup yet.')).toBeInTheDocument();
    expect(screen.queryByText('Set your lineup')).not.toBeInTheDocument();
  });
});

describe('LeagueMatchupsPanel 9-Cat H2H strategy cues (ratio volume, margins, closest categories, man-games)', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  const starter = (id: string, state: string, slot = 'MID') => ({
    playerId: id,
    name: `Player ${id}`,
    position: slot === 'INTERCHANGE' ? 'MID' : slot,
    slot,
    slotIndex: 0,
    total: 0,
    hasStats: state === 'FINAL',
    club: 'Geelong',
    game:
      state === 'BYE'
        ? { state: 'BYE' }
        : {
            state,
            opponent: 'Hawthorn',
            points: state === 'FINAL' ? 90 : null,
            opponentPoints: state === 'FINAL' ? 80 : null,
            startsAt: null,
          },
    categories: [],
  });

  it('renders DE% disposal volume, signed margins honouring LOW_WINS, and the live Closest categories strip', async () => {
    authenticatedFetchMock.mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            round: 4,
            availableRounds: [4],
            lineupSlots: { DEF: 1, MID: 2, RUC: 0, FWD: 0, UTIL: 0 },
            matchups: [
              {
                id: 'm1',
                round: 4,
                status: 'LIVE',
                provisional: true,
                homeMember: {
                  id: 'h',
                  teamName: 'Ball Magnets',
                  players: [
                    starter('h1', 'FINAL', 'DEF'),
                    starter('h2', 'IN_PROGRESS', 'MID'),
                    starter('h3', 'SCHEDULED', 'MID'),
                    starter('h4', 'SCHEDULED', 'INTERCHANGE'),
                  ],
                },
                awayMember: {
                  id: 'a',
                  teamName: 'Hard Ball Gets',
                  players: [
                    starter('a1', 'FINAL', 'DEF'),
                    starter('a2', 'FINAL', 'MID'),
                    starter('a3', 'SCHEDULED', 'MID'),
                  ],
                },
                homeCategoryWins: 2,
                awayCategoryWins: 2,
                drawnCategories: 1,
                categoryRows: [
                  {
                    category: 'goals',
                    label: 'Goals',
                    shortLabel: 'G',
                    homeValue: 18,
                    awayValue: 9,
                    direction: 'HIGH_WINS',
                    winner: 'home',
                  },
                  {
                    category: 'tackles',
                    label: 'Tackles',
                    shortLabel: 'T',
                    homeValue: 68,
                    awayValue: 74,
                    direction: 'HIGH_WINS',
                    winner: 'away',
                  },
                  {
                    category: 'intercepts',
                    label: 'Intercepts',
                    shortLabel: 'ITC',
                    homeValue: 58,
                    awayValue: 58,
                    direction: 'HIGH_WINS',
                    winner: 'draw',
                  },
                  {
                    category: 'clangers',
                    label: 'Clangers',
                    shortLabel: 'CG',
                    homeValue: 40,
                    awayValue: 44,
                    direction: 'LOW_WINS',
                    winner: 'home',
                  },
                  {
                    category: 'disposalEffPct',
                    label: 'Disposal Efficiency %',
                    shortLabel: 'DE%',
                    homeValue: 76.2,
                    awayValue: 77.1,
                    homeRatio: { numerator: 198, denominator: 260 },
                    awayRatio: { numerator: 84, denominator: 109 },
                    direction: 'HIGH_WINS',
                    winner: 'away',
                  },
                ],
              },
            ],
          },
        }),
      })
    );

    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" viewerMemberId="a" />);

    const table = await totalsTable();
    const homeRow = table.getByRole('row', { name: /Ball Magnets/ });
    const awayRow = table.getByRole('row', { name: /Hard Ball Gets/ });
    expect(within(homeRow).getByText('198/260')).toBeInTheDocument();
    expect(within(homeRow).getByText(/198 effective of 260 disposals/i)).toBeInTheDocument();
    expect(within(awayRow).getByText('84/109')).toBeInTheDocument();

    // Viewer is the away team (Hard Ball Gets), so Your margin reflects away perspective.
    const marginRow = table.getByRole('row', { name: /Your margin/i });
    const marginCells = within(marginRow).getAllByRole('cell');
    expect(marginCells.slice(0, 5).map((cell) => cell.textContent)).toEqual([
      '−9',
      '+6',
      'Level',
      '−4',
      '+0.9%',
    ]);

    // Phone categories table also renders ratio volume and viewer-perspective centre deltas.
    const phoneTable = within(screen.getByRole('table', { name: 'Categories' }));
    expect(phoneTable.getByText('84/109')).toBeInTheDocument();
    expect(phoneTable.getByRole('row', { name: /Clangers/i })).toHaveTextContent('−4');

    // Closest categories region highlights the 3 tightest categories on LIVE matchups.
    const closest = within(screen.getByRole('region', { name: 'Closest categories' }));
    const items = closest.getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent(/ITC.*Level/);
    expect(items[1]).toHaveTextContent(/DE%.*\+0\.9%/);
    expect(items[2]).toHaveTextContent(/T.*\+6/);

    // Live man-games counts played, playing and remaining starters without interchange.
    expect(
      screen.getByText(
        /Ball Magnets: 1 played · 1 playing · 1 to play · Hard Ball Gets: 2 played · 0 playing · 1 to play/
      )
    ).toBeInTheDocument();
  });

  it('shows scheduled starter man-games before bounce-down and omits Closest categories when not live', async () => {
    authenticatedFetchMock.mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            round: 5,
            availableRounds: [5],
            lineupSlots: { DEF: 1, MID: 2, RUC: 0, FWD: 0, UTIL: 0 },
            matchups: [
              {
                id: 'm1',
                round: 5,
                status: 'SCHEDULED',
                homeMember: {
                  id: 'h',
                  teamName: 'Ball Magnets',
                  players: [
                    starter('h1', 'SCHEDULED', 'DEF'),
                    starter('h2', 'SCHEDULED', 'MID'),
                    starter('h3', 'SCHEDULED', 'MID'),
                  ],
                },
                awayMember: {
                  id: 'a',
                  teamName: 'Hard Ball Gets',
                  players: [starter('a1', 'SCHEDULED', 'DEF'), starter('a2', 'BYE', 'MID')],
                },
                homeCategoryWins: 0,
                awayCategoryWins: 0,
                drawnCategories: 0,
                categoryRows: [row('goals', 'Goals', 'G', 0, 0, 'draw')],
              },
            ],
          },
        }),
      })
    );

    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    expect(await screen.findByText(/Ball Magnets: 3 starters scheduled/)).toBeInTheDocument();
    expect(
      screen.getByText(/Hard Ball Gets: 1 starter scheduled · 2 bye or empty/)
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Closest categories' })).not.toBeInTheDocument();
  });

  it('renders an opt-in collapsed provisional projected finish disclosure on LIVE matchups without altering factual totals', async () => {
    const live = respond('LIVE');
    authenticatedFetchMock.mockImplementation(async () => {
      const response = await live();
      const body = await response.json();
      (body.data.matchups[0] as Record<string, unknown>).provisionalProjection = {
        homeCategoryWins: 2,
        awayCategoryWins: 1,
        drawnCategories: 1,
        homeRemainingStarters: 3,
        awayRemainingStarters: 2,
        categoryRows: [
          row('goals', 'Goals', 'G', 21.5, 18, 'home'),
          row('tackles', 'Tackles', 'T', 92, 96.5, 'away'),
          row('intercepts', 'Intercepts', 'ITC', 70, 70, 'draw'),
          row('clangers', 'Clangers', 'CL', 48, 52, 'home', 'LOW_WINS'),
        ],
      };
      return { ok: true, json: async () => body };
    });

    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    // Main factual totals table stays 100% factual.
    const factualTable = await totalsTable();
    expect(factualTable.getByRole('row', { name: /Ball Magnets/ })).toHaveTextContent('14');
    expect(factualTable.getByRole('row', { name: /Ball Magnets/ })).not.toHaveTextContent('21.5');

    // Collapsed native <details> disclosure.
    const summary = screen.getByText('Show provisional projected finish');
    const details = summary.closest('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');

    fireEvent.click(summary);
    expect(details).toHaveAttribute('open');

    const projRegion = within(details!);
    expect(projRegion.getByText('Provisional')).toBeInTheDocument();
    const projTable = within(
      projRegion.getByRole('table', { name: /provisional projected finish by scoring category/i })
    );
    const homeProjRow = projTable.getByRole('row', { name: /Ball Magnets/ });
    expect(homeProjRow).toHaveTextContent('21.5');
    expect(within(homeProjRow).getByText('Projected Goals won')).toBeInTheDocument();
    expect(within(homeProjRow).getByText('Projected Tackles lost')).toBeInTheDocument();
    expect(within(homeProjRow).getByText('Projected Intercepts drawn')).toBeInTheDocument();
    expect(within(homeProjRow).getAllByRole('cell').at(-1)).toHaveTextContent('2');
  });

  it('omits the provisional projected finish disclosure when matchup is FINAL or has no projection', async () => {
    authenticatedFetchMock.mockImplementation(respond('FINAL'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    await totalsTable();
    expect(screen.queryByText('Show provisional projected finish')).not.toBeInTheDocument();
  });
});
