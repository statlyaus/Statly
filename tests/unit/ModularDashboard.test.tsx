import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ManagerHomeLeague } from '@/server/dashboard/managerHome';

const fetchJsonMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => ({ fetchJson: fetchJsonMock }));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn() } }));

import ModularDashboard, {
  buildNeedsYou,
  sortLeagues,
  leagueStatusLabel,
  matchupResultLine,
} from '@/components/dashboard/ModularDashboard';
import { LeagueCard } from '@/components/dashboard/LeagueCard';
import { categoriesBySide, leadLeagueId, streakLabel } from '@/components/dashboard/dashboardModel';
import { formatLeagueTime } from '@/lib/leagueTime';

const now = new Date('2026-09-26T10:00:00.000Z');

function league(overrides: Partial<ManagerHomeLeague> = {}): ManagerHomeLeague {
  return {
    leagueId: 'league-1',
    leagueName: 'Friday Night League',
    teamName: 'Ball Magnets',
    role: 'manager',
    memberCount: 8,
    maxTeams: 10,
    logoUrl: null,
    timeZone: 'Australia/Melbourne',
    status: { kind: 'season_setup' },
    record: null,
    matchup: null,
    lineup: null,
    form: [],
    ladder: null,
    tradeOffersAwaitingYou: { count: 0, earliestExpiresAt: null },
    pendingWaiverClaims: 0,
    ...overrides,
  };
}

const user = { uid: 'user-1', email: 'tester@statly.dev' } as never;

describe('buildNeedsYou', () => {
  it('ranks a live draft above trade offers, live rounds and waiver claims', () => {
    const items = buildNeedsYou(
      [
        league({ leagueId: 'a', pendingWaiverClaims: 2 }),
        league({
          leagueId: 'b',
          status: { kind: 'round_live', roundLabel: 'Round 4', endsAt: null },
          tradeOffersAwaitingYou: { count: 1, earliestExpiresAt: '2026-09-27T09:00:00.000Z' },
        }),
        league({
          leagueId: 'c',
          status: { kind: 'draft_live', draftId: 'draft-1', currentPick: 12, totalPicks: 220 },
          lineup: { round: 5, roundLabel: 'Round 5', filled: 15, required: 19, locksAt: null },
        }),
      ],
      now
    );

    expect(items.map((item) => item.title)).toEqual([
      'Your draft is live',
      '1 trade offer to answer',
      '4 empty lineup spots for Round 5',
      '2 waiver claims pending',
    ]);
    expect(items[0].detail).toBe('Pick 12 of 220 is on the clock.');
    expect(items[0].href).toBe('/drafts/draft-1');
    expect(items[1].href).toBe('/leagues/b?tab=trades');
    expect(items[2].href).toBe('/leagues/c?tab=lineup&round=5');
    expect(items[3].href).toBe('/leagues/a?tab=waivers');
  });

  it('asks only the commissioner to start an overdue draft', () => {
    const overdue = {
      kind: 'draft_scheduled',
      draftId: 'd',
      startsAt: '2026-09-01T00:00:00.000Z',
    } as const;
    expect(buildNeedsYou([league({ status: overdue })], now)).toEqual([]);
    expect(
      buildNeedsYou([league({ role: 'commissioner', status: overdue })], now).map(
        (item) => item.title
      )
    ).toEqual(['Your draft has not started']);
  });

  it('asks you to prepare for a draft only in its last week', () => {
    const titles = (startsAt: string) =>
      buildNeedsYou(
        [league({ status: { kind: 'draft_scheduled', draftId: 'd', startsAt } })],
        now
      ).map((item) => item.title);
    expect(titles('2026-10-03T10:00:00.000Z')).toEqual(['Prepare for your draft']);
    expect(titles('2026-10-03T10:01:00.000Z')).toEqual([]);
  });

  it('ignores drafts that have no start time or already started', () => {
    expect(
      buildNeedsYou(
        [
          league({ status: { kind: 'draft_scheduled', draftId: null, startsAt: null } }),
          league({
            leagueId: 'past',
            status: { kind: 'draft_scheduled', draftId: 'd', startsAt: '2026-09-01T00:00:00.000Z' },
          }),
        ],
        now
      )
    ).toEqual([]);
  });
});

describe('time and status labels', () => {
  it('formats times in the league timezone with its abbreviation', () => {
    expect(formatLeagueTime('2026-10-03T09:30:00.000Z', 'Australia/Melbourne')).toMatch(
      /Sat,? 3 Oct.*7:30.*pm.*AEST/i
    );
  });

  it('falls back to UTC for an unknown timezone', () => {
    expect(formatLeagueTime('2026-10-03T09:30:00.000Z', 'Not/AZone')).toMatch(/UTC/);
  });

  it('describes a scheduled draft without a date honestly', () => {
    expect(
      leagueStatusLabel({ kind: 'draft_scheduled', draftId: null, startsAt: null }, 'UTC', now)
    ).toBe('Draft not scheduled');
  });

  it('does not present a past draft time as upcoming', () => {
    expect(
      leagueStatusLabel(
        { kind: 'draft_scheduled', draftId: 'd', startsAt: '2026-09-01T00:00:00.000Z' },
        'UTC',
        now
      )
    ).toMatch(/^Draft not started \(was set for /);
  });
});

describe('matchupResultLine', () => {
  const base = {
    roundLabel: 'Round 4',
    startsAt: null,
    endsAt: null,
    opponent: null,
    categories: [],
  };
  it('describes live, final and unstarted matchups in plain language', () => {
    expect(
      matchupResultLine({ ...base, status: 'live', yourCategoryWins: 6, opponentCategoryWins: 3 })
    ).toBe('You lead by 3 categories');
    expect(
      matchupResultLine({ ...base, status: 'final', yourCategoryWins: 4, opponentCategoryWins: 5 })
    ).toBe('You lost by 1 category');
    expect(
      matchupResultLine({
        ...base,
        status: 'scheduled',
        yourCategoryWins: 0,
        opponentCategoryWins: 0,
      })
    ).toBe('Not started');
  });

  it('says who forfeited, and never calls a double forfeit drawn', () => {
    const final = { ...base, status: 'final', opponentCategoryWins: 0 } as const;
    expect(matchupResultLine({ ...final, yourCategoryWins: 9, forfeit: 'away' })).toBe(
      'You won by forfeit'
    );
    expect(
      matchupResultLine({
        ...final,
        yourCategoryWins: 0,
        opponentCategoryWins: 9,
        forfeit: 'home',
      })
    ).toBe('You lost by forfeit: your team had no players');
    expect(matchupResultLine({ ...final, yourCategoryWins: 0, forfeit: 'both' })).toBe(
      'Both teams lost by forfeit'
    );
  });
});

describe('sortLeagues', () => {
  it('puts live rounds and live drafts ahead of leagues waiting on a draft', () => {
    const sorted = sortLeagues([
      league({
        leagueId: 'waiting',
        status: { kind: 'draft_scheduled', draftId: null, startsAt: null },
      }),
      league({
        leagueId: 'drafting',
        status: { kind: 'draft_live', draftId: 'd', currentPick: 1, totalPicks: 2 },
      }),
      league({
        leagueId: 'live',
        status: { kind: 'round_live', roundLabel: 'Round 1', endsAt: null },
      }),
    ]);
    expect(sorted.map((item) => item.leagueId)).toEqual(['live', 'drafting', 'waiting']);
  });
});

describe('ModularDashboard', () => {
  it('shows the first four decisions and reveals the rest on request', async () => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: Array.from({ length: 6 }, (_, index) =>
          league({ leagueId: `l${index}`, pendingWaiverClaims: 1 })
        ),
      },
    });

    render(<ModularDashboard user={user} />);

    // Rendered twice and shown once: before the leagues on phones, in the rail from md up.
    const [onPhones, rail, ...others] = await screen.findAllByRole('region', {
      name: /Needs you now/,
    });
    expect(others).toEqual([]);
    expect(onPhones.closest('.md\\:hidden')).not.toBeNull();
    expect(rail.closest('.max-md\\:hidden')).not.toBeNull();
    const leagues = document.getElementById('leagues') as HTMLElement;
    expect(onPhones.compareDocumentPosition(leagues)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(onPhones).getAllByRole('link')).toHaveLength(4);

    expect(within(rail).getAllByRole('link')).toHaveLength(4);
    const toggle = within(rail).getByRole('button', { name: 'Show 2 more tasks' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(within(rail).getAllByRole('link')).toHaveLength(6);
    expect(within(rail).getByRole('button', { name: 'Show fewer tasks' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a live scoreboard with category results that do not rely on colour', async () => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [
          league({
            status: { kind: 'round_live', roundLabel: 'Round 4', endsAt: null },
            record: { wins: 2, losses: 1, draws: 0, rank: 3, teams: 10 },
            form: ['W', 'W', 'L'],
            matchup: {
              roundLabel: 'Round 4',
              status: 'live',
              startsAt: null,
              endsAt: null,
              yourCategoryWins: 5,
              opponentCategoryWins: 4,
              opponent: {
                teamName: 'Hard Ball Gets',
                logoUrl: null,
                record: { wins: 3, losses: 0, draws: 0, rank: 1, teams: 10 },
              },
              categories: [
                {
                  key: 'goals',
                  label: 'Goals',
                  shortLabel: 'G',
                  result: 'won',
                  yourValue: 12,
                  opponentValue: 9,
                },
                {
                  key: 'tackles',
                  label: 'Tackles',
                  shortLabel: 'T',
                  result: 'lost',
                  yourValue: 61,
                  opponentValue: 70,
                },
              ],
            },
          }),
        ],
      },
    });

    render(<ModularDashboard user={user} />);

    const card = await screen.findByRole('article', { name: 'Friday Night League' });
    expect(within(card).getByText('2–1 · 3rd · Won 2')).toBeVisible();
    expect(within(card).getByText('3–0 · 1st')).toBeVisible();
    expect(within(card).getByText('You lead by 1 category')).toHaveTextContent(
      'You lead by 1 category, 5 categories to 4'
    );
    expect(within(card).getByText('Goals: won')).toBeInTheDocument();
    expect(within(card).getByText('Tackles: lost')).toBeInTheDocument();
    const [goals, tackles] = within(
      within(card).getByRole('list', { name: 'Categories' })
    ).getAllByRole('listitem');
    expect(within(goals).getByText('W')).toBeVisible();
    expect(within(tackles).getByText('L')).toBeVisible();
    expect(within(card).queryByRole('table')).toBeNull();
    expect(within(card).getByRole('link', { name: 'Match centre' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=matchups'
    );
    const liveBadge = within(card).getByText('Live');
    expect(liveBadge).toHaveClass('text-status-live');
    expect(liveBadge).not.toHaveClass('text-destructive-text');
    expect(liveBadge).not.toHaveClass('text-destructive');
    expect(screen.getByText('Nothing needs you right now.')).toBeInTheDocument();
    expect(fetchJsonMock).toHaveBeenCalledWith(
      '/api/dashboard/home',
      expect.objectContaining({ userId: 'user-1' })
    );
  });

  it('marks a live draft with the live status token, not the destructive one', async () => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [
          league({
            status: { kind: 'draft_live', draftId: 'draft-1', currentPick: 12, totalPicks: 220 },
          }),
        ],
      },
    });

    render(<ModularDashboard user={user} />);

    const card = await screen.findByRole('article', { name: 'Friday Night League' });
    const liveBadge = within(card)
      .getAllByText('Draft live')
      .find((element) => element.classList.contains('uppercase'));
    expect(liveBadge).toHaveClass('text-status-live');
    expect(liveBadge).not.toHaveClass('text-destructive-text');
    expect(liveBadge).not.toHaveClass('text-destructive');
    expect(liveBadge?.querySelector('[aria-hidden="true"]')).toHaveClass('bg-status-live');
  });

  it('offers joining or creating when the user has no leagues', async () => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: { generatedAt: now.toISOString(), leagues: [] },
    });

    render(<ModularDashboard user={user} />);

    expect(await screen.findByText('You are not in a league yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Join league' })).toHaveAttribute(
      'href',
      '/leagues/join'
    );
  });

  it('shows a retry when loading fails', async () => {
    fetchJsonMock.mockRejectedValue(new Error('offline'));

    render(<ModularDashboard user={user} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Leagues could not be loaded. Try again in a moment.'
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it.each([
    ['commissioner', null, 'Set draft date'],
    ['commissioner', '2026-09-01T00:00:00.000Z', 'Set draft date'],
    ['commissioner', '2026-10-03T10:00:00.000Z', 'View draft details'],
    ['manager', null, 'View draft details'],
  ] as const)('sends a %s with no draft (start %s) to "%s"', async (role, startsAt, name) => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [league({ role, status: { kind: 'draft_scheduled', draftId: null, startsAt } })],
      },
    });
    render(<ModularDashboard user={user} />);

    const card = await screen.findByRole('article', { name: 'Friday Night League' });
    expect(within(card).getByRole('link', { name })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=draft'
    );
    expect(screen.queryByRole('link', { name: /Open (draft )?lobby/ })).toBeNull();
  });

  it('shows pre-draft countdown, fill progress and invite action for a scheduled draft', async () => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [
          league({
            memberCount: 3,
            maxTeams: 12,
            role: 'commissioner',
            inviteCode: 'STATLY2027',
            yourDraftSlot: 4,
            status: {
              kind: 'draft_scheduled',
              draftId: 'draft-1',
              startsAt: '2026-10-03T10:00:00.000Z',
            },
          }),
        ],
      },
    });

    render(<ModularDashboard user={user} />);

    const card = await screen.findByRole('article', { name: 'Friday Night League' });
    expect(within(card).getByText('7d 0h')).toBeVisible();
    expect(within(card).getByRole('progressbar', { name: 'League fill progress' })).toHaveAttribute(
      'aria-valuenow',
      '3'
    );
    expect(within(card).getByRole('button', { name: 'Copy invite link' })).toBeVisible();
    expect(within(card).getByRole('link', { name: 'Open draft lobby' })).toHaveAttribute(
      'href',
      '/drafts/draft-1'
    );
    expect(within(card).getByRole('link', { name: 'Practice draft' })).toHaveAttribute(
      'href',
      '/drafts/practice?leagueId=league-1'
    );
    const shortcuts = within(card).getByRole('navigation', {
      name: 'Friday Night League shortcuts',
    });
    expect(within(shortcuts).getAllByRole('link')).toHaveLength(2);
    expect(within(card).getByRole('link', { name: 'Friday Night League' })).toHaveAttribute(
      'href',
      '/leagues/league-1'
    );
  });

  it('shows a ladder and activity for one league, and for none of several', () => {
    const ladder = [
      {
        position: 1,
        teamName: 'Ball Magnets',
        logoUrl: null,
        wins: 2,
        losses: 1,
        draws: 0,
        categoryWins: 15,
        categoryLosses: 12,
        isYou: true,
      },
    ];
    const recentActivity = [
      {
        id: 'a1',
        content: 'Ball Magnets claimed Errol Gulden from waivers.',
        createdAt: now.toISOString(),
        involvesYourTeam: true,
        involvesOpponent: false,
      },
    ];
    const first = league({ ladder, recentActivity });
    const home = (leagues: ManagerHomeLeague[]) => ({ generatedAt: now.toISOString(), leagues });

    const { unmount } = render(<ModularDashboard user={user} initialHome={home([first])} />);
    expect(screen.getByRole('region', { name: 'Ladder' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'League activity' })).toBeVisible();
    unmount();

    render(
      <ModularDashboard
        user={user}
        initialHome={home([first, league({ leagueId: 'league-2', leagueName: 'Uni Mates' })])}
      />
    );
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.queryByRole('region', { name: 'Ladder' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'League activity' })).toBeNull();
  });

  it('filters league activity down to items involving your team or opponent', async () => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [
          league({
            recentActivity: [
              {
                id: 'a1',
                content: 'Ball Magnets claimed Errol Gulden from waivers.',
                createdAt: '2026-09-26T09:30:00.000Z',
                involvesYourTeam: true,
                involvesOpponent: false,
              },
              {
                id: 'a2',
                content: 'Other FC dropped Isaac Heeney.',
                createdAt: '2026-09-26T08:00:00.000Z',
                involvesYourTeam: false,
                involvesOpponent: false,
              },
            ],
          }),
        ],
      },
    });

    render(<ModularDashboard user={user} />);

    const activity = await screen.findByRole('region', { name: 'League activity' });
    expect(within(activity).getByRole('link', { name: 'All league activity' })).toHaveAttribute(
      'href',
      '/leagues/league-1/social?view=activity'
    );
    expect(within(activity).getByText(/Errol Gulden/)).toBeVisible();
    expect(within(activity).getByText(/Isaac Heeney/)).toBeVisible();

    fireEvent.click(within(activity).getByRole('button', { name: 'Your team (1)' }));
    expect(within(activity).getByText(/Errol Gulden/)).toBeVisible();
    expect(within(activity).queryByText(/Isaac Heeney/)).not.toBeInTheDocument();
  });

  it('says so when the invite link could not be copied', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [
          league({
            memberCount: 8,
            maxTeams: 12,
            inviteCode: 'CODE123',
            status: {
              kind: 'draft_scheduled',
              draftId: 'draft-1',
              startsAt: '2026-10-03T10:00:00.000Z',
            },
          }),
        ],
      },
    });

    render(<ModularDashboard user={user} />);

    const card = await screen.findByRole('article', { name: 'Friday Night League' });
    fireEvent.click(within(card).getByRole('button', { name: 'Copy invite link' }));
    expect(
      await within(card).findByText('Could not copy invite link. Open Teams to copy it manually.')
    ).toBeVisible();
  });

  it('offers no invite, and says so, once no more teams can join', () => {
    render(
      <LeagueCard
        league={league({
          memberCount: 4,
          maxTeams: 12,
          inviteCode: null,
          status: { kind: 'draft_scheduled', draftId: 'draft-1', startsAt: null },
        })}
        now={now}
      />
    );

    expect(screen.getByText(/No more teams can join/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /invite link/i })).not.toBeInTheDocument();
  });

  describe('copying the invite link', () => {
    const inviteLeague = league({
      inviteCode: 'CODE123',
      status: { kind: 'draft_scheduled', draftId: 'draft-1', startsAt: null },
    });

    function setClipboard(value: unknown) {
      Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
    }

    async function pressCopy() {
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /invite link/i }));
      });
    }

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
      vi.useRealTimers();
      setClipboard(undefined);
      Reflect.deleteProperty(document, 'execCommand');
    });

    it('says the link was copied until three seconds after the last press', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      setClipboard({ writeText });
      render(<LeagueCard league={inviteLeague} now={now} />);

      await pressCopy();
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('CODE123'));
      expect(screen.getByRole('button', { name: 'Invite link copied' })).toBeVisible();

      act(() => vi.advanceTimersByTime(2000));
      await pressCopy();
      act(() => vi.advanceTimersByTime(2000));
      expect(screen.getByRole('button', { name: 'Invite link copied' })).toBeVisible();
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.getByRole('button', { name: 'Copy invite link' })).toBeVisible();
    });

    it('still copies in a browser without the Clipboard API', async () => {
      setClipboard(undefined);
      const execCommand = vi.fn(() => true);
      Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
      render(<LeagueCard league={inviteLeague} now={now} />);

      await pressCopy();
      expect(execCommand).toHaveBeenCalledWith('copy');
      expect(screen.getByRole('button', { name: 'Invite link copied' })).toBeVisible();
    });
  });

  describe('the minute refresh of a live round', () => {
    const homeWith = (teamName: string) => ({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [
          league({ teamName, status: { kind: 'round_live', roundLabel: 'Round 4', endsAt: null } }),
        ],
      },
    });

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('shows the new home, and keeps it on screen when a later refresh fails', async () => {
      fetchJsonMock.mockReset().mockResolvedValueOnce(homeWith('Ball Magnets'));
      await act(async () => void render(<ModularDashboard user={user} />));
      expect(screen.getByText('Ball Magnets')).toBeVisible();

      fetchJsonMock.mockResolvedValueOnce(homeWith('Sherrin Sharks'));
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(screen.getByText('Sherrin Sharks')).toBeVisible();

      fetchJsonMock.mockRejectedValueOnce(new Error('offline'));
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(screen.getByText('Sherrin Sharks')).toBeVisible();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();

      expect(fetchJsonMock).toHaveBeenCalledTimes(3);
      for (const [url, options] of fetchJsonMock.mock.calls) {
        expect(url).toBe('/api/dashboard/home');
        expect(options).toEqual({
          fetcher: expect.any(Function),
          userId: 'user-1',
          signal: expect.any(AbortSignal),
        });
      }
    });
  });

  it.each([
    [{ kind: 'draft_live', draftId: 'd', currentPick: 12, totalPicks: 220 }, 'Pick 12', 'of 220'],
    [{ kind: 'draft_paused', draftId: 'd' }, 'Paused', 'draft'],
    [{ kind: 'draft_scheduled', draftId: null, startsAt: null }, 'Not set', 'draft date'],
    [
      { kind: 'draft_scheduled', draftId: 'd', startsAt: '2026-09-01T00:00:00.000Z' },
      'Overdue',
      'draft start',
    ],
  ] as const)(
    'puts the draft on the board in place of an opponent (%o)',
    (status, value, label) => {
      render(<LeagueCard league={league({ status })} now={now} />);
      expect(screen.getByText(value)).toBeVisible();
      expect(screen.getByText(label)).toBeVisible();
    }
  );

  it('shows no score before a matchup starts or when it did not load', () => {
    const matchup = {
      roundLabel: 'Round 4',
      startsAt: null,
      endsAt: null,
      yourCategoryWins: 0,
      opponentCategoryWins: 0,
      opponent: { teamName: 'Hard Ball Gets', logoUrl: null, record: null },
      categories: [],
    };
    const status = { kind: 'round_live', roundLabel: 'Round 4', endsAt: null } as const;
    const { rerender } = render(
      <LeagueCard
        league={league({ status, matchup: { ...matchup, status: 'scheduled' } })}
        now={now}
      />
    );
    expect(screen.getByText('Not started')).toBeVisible();
    expect(screen.queryByText('0')).toBeNull();

    rerender(
      <LeagueCard
        league={league({ status, matchup: { ...matchup, status: 'live', scoreUnavailable: true } })}
        now={now}
      />
    );
    expect(screen.getByText('Score didn’t load')).toBeVisible();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('gives a round date its own line on a phone, clear of the league name', () => {
    const { rerender } = render(
      <LeagueCard
        league={league({
          status: {
            kind: 'round_upcoming',
            roundLabel: 'Round 22',
            startsAt: '2026-10-03T09:30:00.000Z',
          },
        })}
        now={now}
      />
    );
    const header = () => screen.getByRole('heading', { level: 3 }).parentElement;
    expect(header()).toHaveTextContent(/Round 22 starts Sat/);
    expect(header()).toHaveClass('max-md:flex-col');

    rerender(<LeagueCard league={league()} now={now} />);
    expect(header()).not.toHaveClass('max-md:flex-col');
  });

  it('puts no category on a side when both teams forfeited', () => {
    render(
      <LeagueCard
        league={league({
          status: { kind: 'season_complete' },
          matchup: {
            roundLabel: 'Round 4',
            status: 'final',
            startsAt: null,
            endsAt: null,
            yourCategoryWins: 0,
            opponentCategoryWins: 0,
            forfeit: 'both',
            opponent: { teamName: 'Hard Ball Gets', logoUrl: null, record: null },
            categories: [
              {
                key: 'goals',
                label: 'Goals',
                shortLabel: 'G',
                result: 'lost',
                yourValue: 0,
                opponentValue: 0,
              },
            ],
          },
        })}
        now={now}
      />
    );
    expect(screen.getByText('Both teams lost by forfeit')).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Categories' })).toBeNull();
  });

  it('gives the bye, and the gap between seasons, their own half of the board', () => {
    const record = { wins: 9, losses: 2, draws: 0, rank: 3, teams: 10 };
    const { rerender } = render(
      <LeagueCard
        league={league({
          status: { kind: 'round_live', roundLabel: 'Round 4', endsAt: null },
          matchup: {
            roundLabel: 'Round 4',
            status: 'live',
            startsAt: null,
            endsAt: null,
            yourCategoryWins: 0,
            opponentCategoryWins: 0,
            opponent: null,
            categories: [],
          },
        })}
        now={now}
      />
    );
    expect(screen.getByText('Bye')).toBeVisible();

    rerender(
      <LeagueCard league={league({ status: { kind: 'season_complete' }, record })} now={now} />
    );
    expect(screen.getByText('3rd')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ladder' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=standings'
    );
  });
});

describe('the card model', () => {
  it('orders categories yours, level, then theirs', () => {
    const category = (shortLabel: string, result: 'won' | 'lost' | 'drawn') => ({
      key: 'goals' as const,
      label: shortLabel,
      shortLabel,
      result,
      yourValue: 1,
      opponentValue: 1,
    });
    const sorted = categoriesBySide({
      roundLabel: 'Round 4',
      status: 'live',
      startsAt: null,
      endsAt: null,
      yourCategoryWins: 2,
      opponentCategoryWins: 1,
      opponent: null,
      categories: [
        category('T', 'lost'),
        category('G', 'won'),
        category('CM', 'drawn'),
        category('CP', 'won'),
      ],
    });
    expect(sorted.map((item) => item.shortLabel)).toEqual(['G', 'CP', 'CM', 'T']);
  });

  it('names a run of two or more results, and says when it may be longer', () => {
    expect(streakLabel([])).toBeNull();
    expect(streakLabel(['W', 'L'])).toBeNull();
    expect(streakLabel(['L', 'L', 'W'])).toBe('Lost 2');
    expect(streakLabel(['W', 'W', 'W', 'W', 'W'])).toBe('Won 5+');
  });

  it('gives the primary button to a live draft, and to no card once the season is on', () => {
    const live = league({
      leagueId: 'live',
      status: { kind: 'round_live', roundLabel: 'Round 1', endsAt: null },
    });
    const drafting = league({
      leagueId: 'drafting',
      status: { kind: 'draft_live', draftId: 'd', currentPick: 1, totalPicks: 2 },
    });
    expect(leadLeagueId([live, drafting])).toBe('drafting');
    expect(leadLeagueId([live])).toBeNull();
    expect(leadLeagueId([])).toBeNull();
  });
});
