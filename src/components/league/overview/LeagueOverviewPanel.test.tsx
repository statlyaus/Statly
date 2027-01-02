import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { StandingsData } from '@/components/league/standings/standingsFormat';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { League, LeagueMember } from '@/types/leagues';

import { LeagueOverviewPanel } from './LeagueOverviewPanel';

vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: vi.fn() }));

afterEach(() => vi.mocked(authenticatedFetch).mockReset());

const league = {
  id: 'league-1',
  name: 'Review League',
  maxTeams: 12,
  code: 'JOIN1234',
  categories: ['goals', 'tackles', 'inside50s'],
  draftDate: '2027-03-06T08:30:00.000Z',
  timeZone: 'Australia/Melbourne',
} as unknown as League;
const unscheduled = { ...league, draftDate: undefined };

function members(count: number): LeagueMember[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `member-${index}`,
    userId: `user-${index}`,
    teamName: `Team ${index}`,
  })) as unknown as LeagueMember[];
}

function renderPanel(overrides: Partial<React.ComponentProps<typeof LeagueOverviewPanel>> = {}) {
  const onNavigate = vi.fn();
  render(
    <LeagueOverviewPanel
      league={league}
      activeMembers={members(1)}
      draftStatusLabel="Draft blocked"
      waiverPriorityIndex={-1}
      waiverPriorityLabel="Not set"
      waiverPolicyLabel="rolling"
      categoryLabels={['Goals', 'Tackles', 'Inside 50s']}
      waiverClaims={[]}
      waiversStatus="idle"
      tradeDigest={{ actionRequired: 0, pending: 0, recent: [] }}
      onRetryTrades={vi.fn()}
      onRetryWaivers={vi.fn()}
      onNavigate={onNavigate}
      isCommissioner
      draftBlockers={[
        { code: 'insufficient_members', message: 'Needs at least 4 teams to draft.' },
      ]}
      {...overrides}
    />
  );
  return { onNavigate };
}

describe('LeagueOverviewPanel data that came with the page', () => {
  const fromPage = () =>
    ({
      round: { round: 7, roundEndsAt: null, nextLineupLock: null, matchup: null, standings: [] },
    }) as unknown as NonNullable<
      React.ComponentProps<typeof LeagueOverviewPanel>['initialOverview']
    >;

  it('shows it without asking the API again, then reads fresh data when reopened', () => {
    vi.mocked(authenticatedFetch).mockReturnValue(new Promise(() => undefined));
    const initialOverview = fromPage();

    renderPanel({ currentUserId: 'user-0', initialOverview });
    expect(authenticatedFetch).not.toHaveBeenCalled();
    cleanup();

    renderPanel({ currentUserId: 'user-0', initialOverview });
    expect(vi.mocked(authenticatedFetch).mock.calls.map(([url]) => url)).toEqual([
      '/api/leagues/league-1/matchups',
    ]);
  });

  it('refreshes while the round is live, and keeps what is shown if a refresh fails', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(authenticatedFetch).mockRejectedValue(new TypeError('Failed to fetch'));
      const initialOverview = fromPage();
      const standings = { teams: [], liveRound: 7 } as unknown as StandingsData;
      renderPanel({ currentUserId: 'user-0', initialOverview, standings });
      expect(authenticatedFetch).not.toHaveBeenCalled();

      await act(async () => vi.advanceTimersByTime(60_000));
      expect(authenticatedFetch).toHaveBeenCalledTimes(1);
      expect(screen.queryByText('Your matchup did not load.')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('starts refreshing by itself once the round starts', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(authenticatedFetch).mockReturnValue(new Promise(() => undefined));
      const initialOverview = fromPage();
      initialOverview.round.matchup = {
        status: 'SCHEDULED',
        startsAt: new Date(Date.now() + 90_000).toISOString(),
        categories: [],
      } as unknown as typeof initialOverview.round.matchup;
      const onRefreshStandings = vi.fn();
      renderPanel({ currentUserId: 'user-0', initialOverview, onRefreshStandings });

      await act(async () => vi.advanceTimersByTime(60_000));
      expect(authenticatedFetch).not.toHaveBeenCalled();
      await act(async () => vi.advanceTimersByTime(60_000));
      expect(onRefreshStandings).toHaveBeenCalled();
      expect(authenticatedFetch).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks the API when the page could not read it', () => {
    vi.mocked(authenticatedFetch).mockReturnValue(new Promise(() => undefined));
    renderPanel({ currentUserId: 'user-0', initialOverview: null });
    expect(authenticatedFetch).toHaveBeenCalledTimes(1);
  });
});

describe('LeagueOverviewPanel first-run checklist', () => {
  const checklist = () => screen.getByRole('region', { name: /get your league ready/i });

  // ShareButton.test.tsx covers the share sheet and the copy fallbacks; this checks the wiring.
  it('invites managers with a join link, keeping the code visible for typing in', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderPanel();

    expect(within(checklist()).getByText(/1 of 12 teams/i)).toBeInTheDocument();
    expect(within(checklist()).getByText('JOIN1234')).toBeInTheDocument();
    expect(
      within(checklist()).getByText(
        'Anyone with the link or code can join until the league is full, its fixtures are set or the draft starts.'
      )
    ).toBeInTheDocument();

    fireEvent.click(within(checklist()).getByRole('button', { name: 'Share invite' }));
    expect(
      await within(checklist()).findByRole('button', { name: 'Link copied' })
    ).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(
      'https://fantasy.statly.com.au/leagues/join?code=JOIN1234'
    );
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  });

  it.each(['competition_published', 'draft_started', 'full'] as const)(
    'offers no invite while joining is closed (%s), and brings it back when it opens',
    (joinStatus) => {
      renderPanel({ league: { ...league, joinStatus } });
      expect(within(checklist()).getByText('Draft')).toBeInTheDocument();
      expect(screen.queryByText('Invite managers')).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: 'Share invite' })).not.toBeInTheDocument();
      cleanup();

      renderPanel({ league: { ...league, joinStatus: 'open' } });
      expect(within(checklist()).getByText('Invite managers')).toBeInTheDocument();
    }
  );

  it('does not call a spot held for an imported team open', () => {
    renderPanel({ league: { ...league, unclaimedMigrationSlotCount: 11 } });
    expect(screen.getByText('1 of 12 · 11 to be claimed')).toBeInTheDocument();
  });

  it('copies a group chat message for this league, and shows it when copying fails', async () => {
    renderPanel();
    const copy = () =>
      fireEvent.click(within(checklist()).getByRole('button', { name: 'Copy group chat message' }));

    copy();
    const failed = await within(checklist()).findByRole('alert');
    expect(failed).toHaveTextContent('Copy failed. Select the message and copy it.');
    expect(failed).toHaveTextContent('Each of the 3 categories you win counts on the ladder.');
    expect(within(checklist()).queryByRole('button', { name: 'Message copied' })).toBeNull();

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    copy();
    expect(
      await within(checklist()).findByRole('button', { name: 'Message copied' })
    ).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('Join Review League on Statly'));
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  });

  it('shows the draft date and time, and how many teams the draft needs', () => {
    const { onNavigate } = renderPanel({
      draftBlockers: [
        { code: 'insufficient_members', message: 'At least two league members are required.' },
        { code: 'draft_room_missing', message: 'The draft room has not been created yet.' },
      ],
    });

    const draft = within(checklist()).getByText('Draft').parentElement!;
    expect(within(draft).getByText(/6 Mar/)).toBeInTheDocument();
    expect(
      within(draft).getByText('Needs at least 4 teams to draft (1 joined)')
    ).toBeInTheDocument();
    expect(screen.queryByText(/at least two league members/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/draft room has not been created/i)).not.toBeInTheDocument();

    fireEvent.click(within(checklist()).getByRole('button', { name: /open draft/i }));
    expect(onNavigate).toHaveBeenCalledWith('draft');
  });
  it('asks the commissioner to set a draft date when there is none', () => {
    const { onNavigate } = renderPanel({
      league: unscheduled,
      draftBlockers: [
        { code: 'draft_time_missing', message: 'A draft date and time is required.' },
      ],
    });
    expect(within(checklist()).getByText('Not scheduled')).toBeInTheDocument();

    fireEvent.click(within(checklist()).getByRole('button', { name: /set draft date/i }));
    expect(onNavigate).toHaveBeenCalledWith('league-settings');
  });
  it('never shows player-pool problems to a commissioner', () => {
    renderPanel({
      draftBlockers: [
        { code: 'player_pool_empty', message: 'No active players are available for this draft.' },
        { code: 'position_pool_shortage', message: 'DEF roster settings require 5 players.' },
      ],
    });
    expect(screen.queryByText(/active players/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/DEF roster/i)).not.toBeInTheDocument();
  });

  it('hides the checklist when the league is full and only system problems remain', () => {
    renderPanel({
      activeMembers: members(12),
      draftBlockers: [
        { code: 'player_pool_empty', message: 'No active players are available for this draft.' },
        { code: 'draft_room_missing', message: 'The draft room has not been created yet.' },
      ],
    });
    expect(
      screen.queryByRole('region', { name: /get your league ready/i })
    ).not.toBeInTheDocument();
  });

  it('still shows the draft date while only system problems block the draft', () => {
    renderPanel({
      draftBlockers: [{ code: 'player_pool_empty', message: 'No active players.' }],
    });
    const draft = within(checklist()).getByText('Draft').parentElement!;
    expect(within(draft).getByText(/6 Mar/)).toBeInTheDocument();
    expect(within(checklist()).queryByText('Ready')).not.toBeInTheDocument();
    expect(screen.queryByText(/active players/i)).not.toBeInTheDocument();
  });
  it('stops asking for teams once enough have joined', () => {
    renderPanel({ activeMembers: members(2), draftBlockers: [] });
    expect(within(checklist()).queryByText(/needs at least 4 teams/i)).not.toBeInTheDocument();
  });
  it('only asks for fixtures when the league generates them manually', async () => {
    vi.mocked(authenticatedFetch).mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ success: true, data: { round: 1, matchups: [], standings: [] } })
        )
    );

    renderPanel({
      currentUserId: 'user-0',
      league: { ...league, fixtureGenerationMode: 'MANUAL' },
    });
    expect(await within(checklist()).findByText('Fixtures')).toBeInTheDocument();
    fireEvent.click(within(checklist()).getByRole('button', { name: /open match centre/i }));

    cleanup();
    renderPanel({ currentUserId: 'user-0' });
    await screen.findByRole('table', { name: /preview of your weekly matchup/i });
    expect(within(checklist()).queryByText('Fixtures')).not.toBeInTheDocument();
  });

  it('does not repeat the draft status the league details already show', () => {
    renderPanel({ draftBlockers: [], draftStatusLabel: 'Draft room open' });

    expect(screen.getAllByText('Draft room open')).toHaveLength(1);
    expect(checklist()).toBeInTheDocument();
  });

  it('does not show the checklist to a manager who is not a commissioner', () => {
    renderPanel({ isCommissioner: false });
    expect(
      screen.queryByRole('region', { name: /get your league ready/i })
    ).not.toBeInTheDocument();
  });

  it('stops asking for managers and a draft date once the draft is done, even if a team leaves', () => {
    renderPanel({
      league: { ...league, draftReadiness: { status: 'completed' } } as typeof league,
      activeMembers: members(3),
    });
    expect(
      screen.queryByRole('region', { name: /get your league ready/i })
    ).not.toBeInTheDocument();
  });

  it('hides the checklist once the league is full and the draft has no blockers', () => {
    const { onNavigate } = renderPanel({ activeMembers: members(12), draftBlockers: [] });
    expect(
      screen.queryByRole('region', { name: /get your league ready/i })
    ).not.toBeInTheDocument();

    const beforeDraft = screen.getByRole('region', { name: /before the draft/i });
    expect(within(beforeDraft).getByText(/6 Mar/)).toBeInTheDocument();
    fireEvent.click(within(beforeDraft).getByRole('button', { name: 'Open draft' }));
    expect(onNavigate).toHaveBeenCalledWith('draft');
    fireEvent.click(within(beforeDraft).getByRole('button', { name: 'Research players' }));
    expect(onNavigate).toHaveBeenCalledWith('players');
  });

  it('shows the nine-category preview instead of nothing while there are no fixtures', () => {
    renderPanel();
    expect(
      screen.getByRole('table', { name: /preview of your weekly matchup, no fixtures yet/i })
    ).toBeInTheDocument();
  });

  it('explains scoringMode in plain Australian English, badges Lower wins and Team ratio categories, and links to a league-matched practice mock draft', () => {
    renderPanel({
      activeMembers: members(12),
      draftBlockers: [],
      league: {
        ...league,
        scoringMode: 'H2H_MOST_CATEGORIES',
        categories: ['goals', 'turnovers', 'disposalEffPct'],
        categoryDirections: { turnovers: 'LOW_WINS' },
      },
      categoryLabels: ['Goals', 'Turnovers', 'Disposal Efficiency %'],
    });

    const beforeDraft = screen.getByRole('region', { name: /before the draft/i });
    expect(within(beforeDraft).getByRole('link', { name: 'Practice mock draft' })).toHaveAttribute(
      'href',
      '/drafts/practice?leagueId=league-1'
    );
    expect(
      within(beforeDraft).getByText('New to category leagues? How drafting and scoring work')
    ).toBeInTheDocument();
    expect(
      within(beforeDraft).getByRole('link', { name: /read the full draft and scoring guide/i })
    ).toHaveAttribute('href', '/help#draft');

    const detailsCard = screen.getByRole('region', { name: /league details/i });
    expect(within(detailsCard).getByText('Most categories')).toBeInTheDocument();
    expect(within(detailsCard).getByText('Lower wins')).toBeInTheDocument();
    expect(within(detailsCard).getByText('Team ratio')).toBeInTheDocument();

    const matchupPreview = screen.getByRole('region', { name: /your weekly matchup/i });
    expect(matchupPreview).toHaveTextContent(/winning more categories than your opponent/i);
  });
});

describe('LeagueOverviewPanel on a phone', () => {
  afterEach(() => vi.unstubAllGlobals());

  // jsdom applies no CSS, so what a phone hides is known by its class.
  const shownHeadings = () =>
    screen
      .getAllByRole('heading', { level: 2 })
      .filter((heading) => !heading.closest('.max-md\\:hidden, .sr-only'))
      .map((heading) => heading.textContent);

  it('puts what waits on the coach before the teams, and the group chat reminder last', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    renderPanel({
      activeMembers: members(12),
      draftBlockers: [],
      league: { ...league, draftDate: new Date(Date.now() + 864e5).toISOString() },
      waiverClaims: [{ id: 'claim-1', playerName: 'A Player' }],
      waiversStatus: 'ready',
    });

    expect(shownHeadings()).toEqual([
      'Before the draft',
      'Your weekly matchup',
      'Waiver position',
      'Trade offers',
      'League details',
      'Teams',
      'Group chat reminder',
    ]);
    const ids = [...document.querySelectorAll('[id]')].map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('LeagueOverviewPanel group chat reminder', () => {
  const card = () => screen.getByRole('region', { name: 'Group chat reminder' });
  const noCard = () => screen.queryByRole('region', { name: 'Group chat reminder' });
  const hoursAway = (hours: number) => new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
  const beforeDraft = { ...league, draftDate: hoursAway(48) };
  const drafted = { ...beforeDraft, draftReadiness: { status: 'completed' } } as unknown as League;
  const answerWithLock = (at: string) =>
    vi.mocked(authenticatedFetch).mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: { round: 3, nextLineupLock: { round: 4, at, wholeRound: true } },
          })
        )
    );

  it('copies the draft reminder, and says so when copying fails', async () => {
    renderPanel({ league: beforeDraft, draftBlockers: [] });
    expect(card()).toHaveTextContent('Review League drafts on');

    fireEvent.click(within(card()).getByRole('button', { name: 'Copy reminder' }));
    expect(await within(card()).findByRole('alert')).toHaveTextContent(
      'Copy failed. Select the message and copy it.'
    );

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    fireEvent.click(within(card()).getByRole('button', { name: 'Copy reminder' }));
    expect(
      await within(card()).findByRole('button', { name: 'Reminder copied' })
    ).toBeInTheDocument();
    expect(within(card()).queryByRole('alert')).toBeNull();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining('?tab=draft'));
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
  });

  it('turns to the next lineup lock once the draft is done', async () => {
    answerWithLock(hoursAway(24));
    renderPanel({ league: drafted, currentUserId: 'user-0' });
    expect(await screen.findByText(/Round 4 lineups lock on/)).toHaveTextContent('?tab=lineup');
    expect(card()).not.toHaveTextContent('drafts on');
  });

  it('keeps quiet until the week of the lock', async () => {
    answerWithLock(hoursAway(24 * 8));
    renderPanel({ league: drafted, currentUserId: 'user-0' });
    await screen.findByRole('region', { name: /weekly matchup/i });
    expect(noCard()).toBeNull();
  });

  it('is only for commissioners, and only for a draft still to come', () => {
    renderPanel({ league: beforeDraft, draftBlockers: [], isCommissioner: false });
    expect(noCard()).toBeNull();
    cleanup();
    renderPanel({ league: { ...league, draftDate: hoursAway(-1) }, draftBlockers: [] });
    expect(noCard()).toBeNull();
    cleanup();
    renderPanel({ league: unscheduled, draftBlockers: [] });
    expect(noCard()).toBeNull();
    cleanup();
    // Too few teams to draft, the panel's default here.
    renderPanel({ league: beforeDraft });
    expect(noCard()).toBeNull();
  });
});

describe('LeagueOverviewPanel failed reads', () => {
  const roundOne = () =>
    new Response(
      JSON.stringify({ success: true, data: { round: 1, matchups: [], standings: [] } })
    );

  it('says the matchup did not load instead of showing the pre-season preview, and retries', async () => {
    let matchupsUp = false;
    vi.mocked(authenticatedFetch).mockImplementation(async (url) =>
      String(url).endsWith('/matchups') && matchupsUp
        ? roundOne()
        : new Response(JSON.stringify({ error: 'boom' }), { status: 500 })
    );
    renderPanel({ currentUserId: 'user-0' });

    expect(await screen.findByText('Your matchup did not load.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /no fixtures yet/i })).not.toBeInTheDocument();
    // The other parts still show.
    expect(screen.getByText('No pending trade offers.')).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'League teams' })).toBeInTheDocument();

    matchupsUp = true;
    fireEvent.click(screen.getByRole('button', { name: 'Try again to load your matchup' }));

    expect(await screen.findByRole('table', { name: /no fixtures yet/i })).toBeInTheDocument();
    expect(screen.queryByText('Your matchup did not load.')).not.toBeInTheDocument();
  });

  it('treats a dropped connection as a failed matchup read', async () => {
    vi.mocked(authenticatedFetch).mockRejectedValue(new TypeError('Failed to fetch'));
    renderPanel({ currentUserId: 'user-0' });

    expect(await screen.findByText('Your matchup did not load.')).toBeInTheDocument();
  });

  it('never says there are no trade offers when they did not load', () => {
    const onRetryTrades = vi.fn();
    renderPanel({ tradeDigest: null, onRetryTrades });

    expect(screen.getByText('Your trade offers did not load.')).toBeInTheDocument();
    expect(screen.queryByText('No pending trade offers.')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again to load your trade offers' }));
    expect(onRetryTrades).toHaveBeenCalledTimes(1);
  });

  it('shows the balance and FAAB bidding where waivers run on bids, never a rolling order', () => {
    renderPanel({
      league: { ...league, faabBudget: 100 },
      waiversStatus: 'ready',
      waiverPriorityIndex: 2,
      waiverPriorityLabel: 'Priority 3',
      faabRemaining: 87,
    });

    const card = screen.getByRole('region', { name: 'FAAB balance' });
    expect(within(card).getByText('$87 of $100 left')).toBeInTheDocument();
    expect(
      within(card).getByText('FAAB bidding. Priority 3 settles tied bids')
    ).toBeInTheDocument();
    expect(screen.getAllByText('FAAB bidding')).toHaveLength(1);
    expect(screen.queryByText(/rolling/iu)).not.toBeInTheDocument();
  });

  it('claims no balance before it loads', () => {
    renderPanel({ league: { ...league, faabBudget: 100 }, waiversStatus: 'error' });

    expect(screen.getByText('$100 season budget')).toBeInTheDocument();
    expect(screen.queryByText(/left$/u)).not.toBeInTheDocument();
  });

  it('never says there are no waiver bids when they did not load', () => {
    const onRetryWaivers = vi.fn();
    renderPanel({
      waiversStatus: 'error',
      waiverPriorityIndex: 1,
      waiverPriorityLabel: 'Priority 2',
      onRetryWaivers,
    });

    expect(screen.getByText('Your waiver bids did not load.')).toBeInTheDocument();
    expect(screen.queryByText('No pending waiver bids.')).not.toBeInTheDocument();
    expect(screen.getByText('Priority 2')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again to load your waiver bids' }));
    expect(onRetryWaivers).toHaveBeenCalledTimes(1);
  });
});

describe('LeagueOverviewPanel premier banner', () => {
  const grandFinal = {
    id: 'gf',
    round: 12,
    bracketKey: 'GF',
    status: 'FINAL',
    homeMemberId: 'fourth',
    awayMemberId: 'second',
    homeTeamName: 'Fourth FC',
    awayTeamName: 'Second United',
    homeCategoryWins: 4,
    awayCategoryWins: 4,
    drawnCategories: 1,
    winnerMemberId: null,
  };

  async function renderWithStandings(standings: object) {
    vi.mocked(authenticatedFetch).mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ success: true, data: { round: 12, matchups: [], standings: [] } })
        )
    );
    renderPanel({
      currentUserId: 'user-0',
      standings: { teams: [], ...standings } as unknown as StandingsData,
    });
    await screen.findByRole('table', { name: /preview of your weekly matchup/i });
  }

  it('names the higher seed after a drawn Grand Final and says why', async () => {
    await renderWithStandings({
      champion: { outcome: 'HIGHER_SEED', memberId: 'second' },
      finalsMatchups: [grandFinal],
    });

    const banner = (await screen.findByText(/League Premier/)).parentElement!;
    expect(banner).toHaveTextContent(
      'League PremierSecond UnitedGrand Final drawn, won as the higher seedGrand Final: Fourth FC 4–4 Second United'
    );
  });

  it('names an outright winner with no note', async () => {
    await renderWithStandings({
      champion: { outcome: 'GRAND_FINAL_WINNER', memberId: 'fourth' },
      finalsMatchups: [{ ...grandFinal, homeCategoryWins: 5, winnerMemberId: 'fourth' }],
    });

    const banner = (await screen.findByText(/League Premier/)).parentElement!;
    expect(banner).toHaveTextContent(
      'League PremierFourth FCGrand Final: Fourth FC 5–4 Second United'
    );
  });

  it.each([
    ['before the Grand Final is final', null, 'LIVE'],
    [
      'after a drawn one with no seeds to go by',
      { outcome: 'GRAND_FINAL_DRAWN', memberId: null },
      'FINAL',
    ],
  ])('names no one %s', async (_label, champion, status) => {
    await renderWithStandings({ champion, finalsMatchups: [{ ...grandFinal, status }] });

    expect(screen.queryByText(/League Premier/)).not.toBeInTheDocument();
  });
});
