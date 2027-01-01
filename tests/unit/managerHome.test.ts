import { describe, expect, it, vi } from 'vitest';

import { deriveSeasonStatus, loadManagerHome } from '@/server/dashboard/managerHome';
import type { LeagueSeasonState } from '@/server/leagues/seasonState';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: {} }));
const now = new Date('2026-09-26T10:00:00.000Z');

function member(id: string, teamName: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    teamName,
    teamLogoUrl: null,
    draftSlot: null,
    isActive: true,
    status: 'ACTIVE',
    ...overrides,
  };
}

function membership(overrides: Record<string, unknown> = {}) {
  const { league: leagueOverrides, ...rest } = overrides as {
    league?: Record<string, unknown>;
  };
  return {
    id: 'member-1',
    role: 'MANAGER',
    teamName: 'Ball Magnets',
    teamLogoUrl: null,
    isActive: true,
    status: 'ACTIVE',
    league: {
      id: 'league-1',
      name: 'Friday Night League',
      activeSeasonId: 'season-1',
      categoriesJson: ['goals', 'tackles'],
      settings: {
        maxTeams: 10,
        timeZone: 'Australia/Melbourne',
        startAt: new Date('2026-10-03T09:30:00.000Z'),
        lineupSlotsJson: null,
        rosterSize: 18,
        benchSize: 4,
      },
      activeSeason: { label: '2026 Season' },
      drafts: [],
      members: [
        member('member-1', 'Ball Magnets'),
        member('member-2', 'Hard Ball Gets'),
        member('member-3', 'Gone FC', { isActive: false, status: 'REMOVED' }),
      ],
      ...leagueOverrides,
    },
    ...rest,
  };
}

function buildClient(input: {
  memberships: unknown[];
  offers?: unknown[];
  claims?: unknown[];
  standings?: unknown[];
  matchup?: unknown;
  lineup?: unknown;
  recentScores?: unknown[];
  tieBreakRows?: unknown[];
  activity?: unknown[];
}) {
  return {
    leagueMember: { findMany: vi.fn().mockResolvedValue(input.memberships) },
    leagueTradeOffer: { findMany: vi.fn().mockResolvedValue(input.offers ?? []) },
    teamAction: { findMany: vi.fn().mockResolvedValue(input.claims ?? []) },
    leagueStanding: { findMany: vi.fn().mockResolvedValue(input.standings ?? []) },
    leagueMatchup: {
      findMany: vi.fn().mockResolvedValue(input.matchup ? [input.matchup] : []),
    },
    leagueLineup: {
      findMany: vi.fn().mockResolvedValue(input.lineup ? [input.lineup] : []),
    },
    leagueMatchupScore: { findMany: vi.fn().mockResolvedValue(input.recentScores ?? []) },
    $queryRaw: vi.fn().mockResolvedValue(input.tieBreakRows ?? []),
    league: {},
    leagueCompetitionRound: { findMany: vi.fn().mockResolvedValue([]) },
    socialMessage: { findMany: vi.fn().mockResolvedValue(input.activity ?? []) },
  };
}

function seasonState(overrides: Partial<LeagueSeasonState> = {}): LeagueSeasonState {
  return {
    leagueId: 'league-1',
    season: null,
    competitionStatus: 'ACTIVE',
    fixtureVersion: 1,
    schedule: [],
    ...overrides,
  };
}

function round(status: 'scheduled' | 'no_matchup' | 'in_progress' | 'final', n: number) {
  return {
    id: `round-${n}`,
    round: n,
    roundLabel: `Round ${n}`,
    aflRound: n,
    phase: 'regular' as const,
    status,
    current: status === 'in_progress',
    startsAt: `2026-09-2${n}T09:00:00.000Z`,
    endsAt: `2026-09-2${n + 1}T09:00:00.000Z`,
  };
}

function standing(memberId: string, wins: number, losses: number, leagueId = 'league-1') {
  return {
    id: `standing-${memberId}`,
    leagueId,
    memberId,
    wins,
    losses,
    draws: 0,
    categoryWins: wins * 5,
    categoryLosses: losses * 5,
    categoryDraws: 0,
    pointsFor: 0,
    pointsAgainst: 0,
  };
}

describe('loadManagerHome', () => {
  it('returns no leagues when the user has no active membership', async () => {
    const client = buildClient({
      memberships: [membership({ isActive: false, status: 'REMOVED' })],
    });

    const home = await loadManagerHome({ userId: 'user-1', now }, client as never);

    expect(home.leagues).toEqual([]);
    expect(client.leagueTradeOffer.findMany).not.toHaveBeenCalled();
  });

  it('reports real member counts, the league timezone and a scheduled draft', async () => {
    const client = buildClient({ memberships: [membership()] });

    const home = await loadManagerHome({ userId: 'user-1', now }, client as never);

    expect(home.leagues).toEqual([
      {
        leagueId: 'league-1',
        leagueName: 'Friday Night League',
        teamName: 'Ball Magnets',
        logoUrl: null,
        role: 'manager',
        memberCount: 2,
        maxTeams: 10,
        timeZone: 'Australia/Melbourne',
        seasonLabel: '2026 Season',
        status: { kind: 'draft_scheduled', draftId: null, startsAt: '2026-10-03T09:30:00.000Z' },
        record: null,
        matchup: null,
        lineup: null,
        form: [],
        ladder: null,
        tradeOffersAwaitingYou: { count: 0, earliestExpiresAt: null },
        pendingWaiverClaims: 0,
        inviteCode: null,
        yourDraftSlot: null,
        categories: [
          { key: 'goals', label: 'Goals', shortLabel: 'G' },
          { key: 'tackles', label: 'Tackles', shortLabel: 'T' },
        ],
        draftSettings: {
          draftType: 'SNAKE',
          pickSeconds: 90,
          rosterSize: 22,
          scoringMode: 'H2H_EACH_CATEGORY',
        },
        members: [
          { teamName: 'Ball Magnets', logoUrl: null, draftSlot: null, isYou: true },
          { teamName: 'Hard Ball Gets', logoUrl: null, draftSlot: null, isYou: false },
        ],
        recentActivity: [],
      },
    ]);
    expect(client.leagueMember.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-1' } })
    );
    expect(client.leagueStanding.findMany).not.toHaveBeenCalled();
  });

  it("shows pick numbers from the draft's order, and none before there is one", async () => {
    const members = [
      member('member-1', 'Ball Magnets', { draftSlot: 1 }),
      member('member-2', 'Hard Ball Gets', { draftSlot: 2 }),
    ];
    const slots = async (drafts: unknown[]) => {
      const client = buildClient({
        memberships: [membership({ draftSlot: 1, league: { drafts, members } })],
      });
      const [league] = (await loadManagerHome({ userId: 'user-1', now }, client as never)).leagues;
      return [league?.yourDraftSlot, league?.members?.map((item) => item.draftSlot)];
    };

    expect(await slots([])).toEqual([null, [null, null]]);
    const orders = [
      { memberId: 'member-1', slot: 2 },
      { memberId: 'member-2', slot: 1 },
    ];
    expect(await slots([{ id: 'd', status: 'SCHEDULED', orders }])).toEqual([2, [2, 1]]);
  });

  it.each([
    ['offers the invite code while teams can join', { competitionStatus: 'SETUP' }, 'STATLY27'],
    ['drops it once the fixtures are set', { competitionStatus: 'PENDING' }, null],
    ['drops it once the league is full', { competitionStatus: 'SETUP', maxTeams: 2 }, null],
  ])('%s', async (_label, settings, inviteCode) => {
    const league = { ...membership().league, inviteCode: 'STATLY27' };
    const client = buildClient({
      memberships: [
        membership({ league: { ...league, settings: { ...league.settings, ...settings } } }),
      ],
    });

    const home = await loadManagerHome({ userId: 'user-1', now }, client as never);

    expect(home.leagues[0].inviteCode).toBe(inviteCode);
  });

  it('loads season-scoped league activity and flags items involving your team', async () => {
    const client = buildClient({
      memberships: [membership()],
      activity: [
        {
          id: 'act-1',
          leagueId: 'league-1',
          content: 'Ball Magnets claimed Nick Daicos from waivers.',
          createdAt: new Date('2026-09-26T09:00:00.000Z'),
        },
        {
          id: 'act-2',
          leagueId: 'league-1',
          content: 'Hard Ball Gets traded with Coastal Sharks.',
          createdAt: new Date('2026-09-26T08:00:00.000Z'),
        },
      ],
    });

    const home = await loadManagerHome({ userId: 'user-1', now }, client as never);

    expect(client.socialMessage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          leagueId: 'league-1',
          seasonId: 'season-1',
          type: 'SYSTEM',
          deletedAt: null,
        },
        take: 6,
      })
    );
    expect(home.leagues[0].recentActivity).toEqual([
      {
        id: 'act-1',
        content: 'Ball Magnets claimed Nick Daicos from waivers.',
        createdAt: '2026-09-26T09:00:00.000Z',
        involvesYourTeam: true,
        involvesOpponent: false,
      },
      {
        id: 'act-2',
        content: 'Hard Ball Gets traded with Coastal Sharks.',
        createdAt: '2026-09-26T08:00:00.000Z',
        involvesYourTeam: false,
        involvesOpponent: false,
      },
    ]);
  });

  it('uses word boundaries for team name matching and queries each league independently', async () => {
    const client = buildClient({
      memberships: [
        membership({ id: 'm1', teamName: 'Cats', league: { id: 'l1', activeSeasonId: 's1' } }),
        membership({ id: 'm2', teamName: 'Lions', league: { id: 'l2', activeSeasonId: 's2' } }),
      ],
    });
    client.socialMessage.findMany
      .mockResolvedValueOnce([
        {
          id: 'a1',
          leagueId: 'l1',
          content: 'Wildcats dropped a player.',
          createdAt: new Date('2026-09-26T09:00:00.000Z'),
        },
        {
          id: 'a2',
          leagueId: 'l1',
          content: 'Cats added a player.',
          createdAt: new Date('2026-09-26T08:00:00.000Z'),
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 'a3',
          leagueId: 'l2',
          content: 'Lions signed a rookie.',
          createdAt: new Date('2026-09-26T07:00:00.000Z'),
        },
      ]);

    const home = await loadManagerHome({ userId: 'user-1', now }, client as never);

    expect(client.socialMessage.findMany).toHaveBeenCalledTimes(2);
    expect(home.leagues[0].recentActivity?.map((e) => e.involvesYourTeam)).toEqual([false, true]);
    expect(home.leagues[1].recentActivity?.map((e) => e.involvesYourTeam)).toEqual([true]);
  });

  it('marks live drafts with the pick on the clock and owners as commissioners', async () => {
    const client = buildClient({
      memberships: [
        membership({
          role: 'OWNER',
          league: { drafts: [{ id: 'draft-9', status: 'LIVE', currentPick: 37, totalPicks: 220 }] },
        }),
      ],
    });

    const home = await loadManagerHome({ userId: 'user-1', now }, client as never);

    expect(home.leagues[0].role).toBe('commissioner');
    expect(home.leagues[0].status).toEqual({
      kind: 'draft_live',
      draftId: 'draft-9',
      currentPick: 37,
      totalPicks: 220,
    });
  });

  it('counts the default lineup of every league with none saved, in one read', async () => {
    const completed = { drafts: [{ id: 'd', status: 'COMPLETED', currentPick: 1, totalPicks: 1 }] };
    const client = buildClient({
      memberships: [
        membership({ league: completed }),
        membership({ id: 'member-9', league: { ...completed, id: 'league-9' } }),
      ],
    });
    const loadSeasonState = vi
      .fn()
      .mockResolvedValue(seasonState({ schedule: [round('scheduled', 3)] }));
    const lineupsWith = async (countUnsaved: () => Promise<ReadonlyMap<string, number>>) => {
      const home = await loadManagerHome(
        { userId: 'user-1', now },
        client as never,
        loadSeasonState,
        undefined,
        countUnsaved
      );
      return home.leagues.map((league) => league.lineup);
    };

    const count = vi.fn().mockResolvedValue(
      new Map([
        ['member-1', 19],
        ['member-9', 17],
      ])
    );
    // A full default leaves nothing to warn about; a gap in it does.
    expect(await lineupsWith(count)).toMatchObject([
      { round: 3, filled: 19, required: 19 },
      { round: 3, filled: 17, required: 19 },
    ]);
    expect(count).toHaveBeenCalledTimes(1);
    expect(count).toHaveBeenCalledWith(
      [
        expect.objectContaining({ memberId: 'member-1', round: 3, aflRound: 3 }),
        expect.objectContaining({ memberId: 'member-9', round: 3, aflRound: 3 }),
      ],
      now
    );

    // Unknown is not empty.
    expect(await lineupsWith(() => Promise.reject(new Error('down')))).toEqual([null, null]);
  });

  it('only counts unexpired proposed offers sent to this user, and their pending claims', async () => {
    const client = buildClient({
      memberships: [membership()],
      offers: [
        { recipientMemberId: 'member-1', expiresAt: new Date('2026-09-28T00:00:00.000Z') },
        { recipientMemberId: 'member-1', expiresAt: new Date('2026-09-27T00:00:00.000Z') },
      ],
      claims: [{ memberId: 'member-1' }],
    });

    const home = await loadManagerHome({ userId: 'user-1', now }, client as never);

    expect(client.leagueTradeOffer.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          recipientMemberId: { in: ['member-1'] },
          thread: expect.objectContaining({ season: expect.any(Object) }),
          status: 'PROPOSED',
          expiresAt: { gt: now },
        }),
      })
    );
    expect(home.leagues[0].tradeOffersAwaitingYou).toEqual({
      count: 2,
      earliestExpiresAt: '2026-09-27T00:00:00.000Z',
    });
    expect(home.leagues[0].pendingWaiverClaims).toBe(1);
  });

  it('builds the record, live matchup and next-round lineup once the draft is complete', async () => {
    const client = buildClient({
      memberships: [
        membership({
          league: { drafts: [{ id: 'd', status: 'COMPLETED', currentPick: 1, totalPicks: 1 }] },
        }),
      ],
      standings: [standing('member-1', 2, 1), standing('member-2', 3, 0)],
      matchup: {
        competitionRoundId: 'round-2',
        homeMemberId: 'member-2',
        awayMemberId: 'member-1',
        byeMemberId: null,
        homeCategoryWins: 1,
        awayCategoryWins: 1,
        scores: [
          {
            memberId: 'member-1',
            categoriesJson: [
              // An away team's own score is stored from its own side, so it reads as home here.
              { category: 'goals', homeValue: 12, awayValue: 9, winner: 'home' },
              { category: 'tackles', homeValue: 50, awayValue: 60, winner: 'away' },
            ],
          },
        ],
      },
      lineup: {
        leagueId: 'league-1',
        memberId: 'member-1',
        round: 3,
        players: Array.from({ length: 15 }, (_, index) => ({ id: `p${index}` })),
      },
      recentScores: [
        { leagueId: 'league-1', memberId: 'member-1', matchupWin: true, matchupLoss: false },
        { leagueId: 'league-1', memberId: 'member-1', matchupWin: false, matchupLoss: true },
        { leagueId: 'league-1', memberId: 'member-1', matchupWin: false, matchupLoss: false },
      ],
    });
    const loadSeasonState = vi.fn().mockResolvedValue(
      seasonState({
        schedule: [round('final', 1), round('in_progress', 2), round('scheduled', 3)],
      })
    );

    // Member 1 is the away team. The matchup's stored wins are not the score until it is final.
    const live = {
      status: 'LIVE' as const,
      homeCategoryWins: 0,
      awayCategoryWins: 2,
      categoryRows: [
        { category: 'goals', homeValue: 4, awayValue: 7, winner: 'away' },
        { category: 'tackles', homeValue: 20, awayValue: 31, winner: 'away' },
      ] as never,
    };
    const loadLive = vi.fn().mockResolvedValue(live);
    const homeWith = async (loadLiveMatchup: typeof loadLive) =>
      (
        await loadManagerHome(
          { userId: 'user-1', now },
          client as never,
          loadSeasonState,
          loadLiveMatchup
        )
      ).leagues[0];
    const league = await homeWith(loadLive);

    expect(loadLive).toHaveBeenCalledWith({ leagueId: 'league-1', userId: 'user-1', round: 2 });
    expect(loadSeasonState).toHaveBeenCalledWith({ leagueId: 'league-1', userId: 'user-1', now });
    expect(league.status).toEqual({
      kind: 'round_live',
      roundLabel: 'Round 2',
      endsAt: '2026-09-23T09:00:00.000Z',
    });
    expect(league.record).toEqual({ wins: 2, losses: 1, draws: 0, rank: 2, teams: 2 });
    expect(league.form).toEqual(['W', 'L', 'D']);
    expect(client.leagueMatchupScore.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            {
              leagueId: 'league-1',
              seasonId: 'season-1',
              memberId: 'member-1',
              status: 'FINAL',
            },
          ],
        },
      })
    );
    expect(client.leagueStanding.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { OR: [{ leagueId: 'league-1', seasonId: 'season-1' }] },
      })
    );
    expect(league.ladder?.map((row) => [row.position, row.teamName, row.isYou])).toEqual([
      [1, 'Hard Ball Gets', false],
      [2, 'Ball Magnets', true],
    ]);
    expect(client.leagueMatchup.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [
            {
              competitionRoundId: 'round-2',
              OR: [
                { homeMemberId: 'member-1' },
                { awayMemberId: 'member-1' },
                { byeMemberId: 'member-1' },
              ],
            },
          ],
        },
      })
    );
    expect(league.matchup).toMatchObject({
      roundLabel: 'Round 2',
      status: 'live',
      yourCategoryWins: 2,
      opponentCategoryWins: 0,
      opponent: { teamName: 'Hard Ball Gets', logoUrl: null },
      categories: [
        { key: 'goals', shortLabel: 'G', result: 'won', yourValue: 7, opponentValue: 4 },
        { key: 'tackles', shortLabel: 'T', result: 'won', yourValue: 31, opponentValue: 20 },
      ],
    });
    expect(league.matchup).not.toHaveProperty('scoreUnavailable');

    const early = await homeWith(vi.fn().mockResolvedValue({ ...live, status: 'SCHEDULED' }));
    expect(early.matchup?.status).toBe('scheduled');

    const failed = await homeWith(vi.fn().mockRejectedValue(new Error('no stats')));
    expect(failed.matchup).toMatchObject({
      status: 'live',
      scoreUnavailable: true,
      categories: [{ result: 'pending', yourValue: null }, { result: 'pending' }],
    });
    expect(league.lineup).toEqual({
      round: 3,
      roundLabel: 'Round 3',
      filled: 15,
      required: 19,
      locksAt: '2026-09-23T09:00:00.000Z',
    });
  });

  it('counts unsaved lineups without waiting for the live score', async () => {
    const client = buildClient({
      memberships: [
        membership({
          league: {
            activeSeasonId: 'season-1',
            drafts: [{ id: 'draft-1', status: 'COMPLETED', currentPick: 1, totalPicks: 1 }],
          },
        }),
      ],
      matchup: {
        competitionRoundId: 'round-2',
        homeMemberId: 'member-1',
        awayMemberId: 'member-2',
        byeMemberId: null,
        homeCategoryWins: 0,
        awayCategoryWins: 0,
        scores: [],
      },
    });
    let finishLive = (_card: null) => {};
    const loadLive = vi.fn(() => new Promise<null>((resolve) => (finishLive = resolve)));
    // Settles the live score only once the count has started: waiting for one first would hang.
    const countUnsaved = vi.fn(async () => {
      finishLive(null);
      return new Map([['member-1', 15]]);
    });

    const home = await loadManagerHome(
      { userId: 'user-1', now },
      client as never,
      vi
        .fn()
        .mockResolvedValue(
          seasonState({ schedule: [round('in_progress', 2), round('scheduled', 3)] })
        ),
      loadLive,
      countUnsaved
    );

    expect(loadLive).toHaveBeenCalledTimes(1);
    expect(home.leagues[0].lineup?.filled).toBe(15);
  });

  it("splits level teams by each league's own tie-break category", async () => {
    const client = buildClient({
      memberships: [
        membership({
          league: {
            categoriesJson: ['tackles', 'goals'],
            activeSeasonId: 'season-1',
            drafts: [{ id: 'draft-1', status: 'COMPLETED', currentPick: 1, totalPicks: 1 }],
          },
        }),
      ],
      standings: [standing('member-1', 1, 1), standing('member-2', 1, 1)],
      tieBreakRows: [
        { memberId: 'member-1', category: 'tackles', stored: [[4, null]] },
        {
          memberId: 'member-2',
          category: 'tackles',
          stored: [
            [3, null],
            [3, null],
          ],
        },
      ],
    });

    const home = await loadManagerHome(
      { userId: 'user-1', now },
      client as never,
      vi.fn().mockResolvedValue(null)
    );

    expect(home.leagues[0].record?.rank).toBe(2);
    // No category is saved in the rules, so the league's first category decides, not goals.
    expect(client.$queryRaw.mock.calls[0]).toContainEqual(['tackles']);
  });
});

describe('deriveSeasonStatus', () => {
  it('treats a missing or unpublished season as setup', () => {
    expect(deriveSeasonStatus(null)).toEqual({ kind: 'season_setup' });
    expect(deriveSeasonStatus(seasonState({ competitionStatus: 'SETUP' }))).toEqual({
      kind: 'season_setup',
    });
  });

  it('returns the next scheduled round when nothing is live', () => {
    expect(
      deriveSeasonStatus(seasonState({ schedule: [round('final', 1), round('scheduled', 2)] }))
    ).toEqual({
      kind: 'round_upcoming',
      roundLabel: 'Round 2',
      startsAt: '2026-09-22T09:00:00.000Z',
    });
  });

  it('reports a complete season', () => {
    expect(deriveSeasonStatus(seasonState({ competitionStatus: 'COMPLETE' }))).toEqual({
      kind: 'season_complete',
    });
    expect(deriveSeasonStatus(seasonState({ schedule: [round('final', 1)] }))).toEqual({
      kind: 'season_complete',
    });
  });
});
