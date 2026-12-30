import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  calculateDraftCompletionPct,
  getDraftHistoryDetail,
  getDraftHistoryList,
  groupPicksByRound,
  parseDraftHistoryLimit,
  type DraftHistoryPick,
} from '@/server/draft/readModels/draftHistoryReadModel';

const basePick = {
  id: 'pick-1',
  slot: 1,
  auto: false,
  madeAt: '2026-06-13T00:00:00.000Z',
  player: {
    id: 'player-1',
    name: 'Caleb Daniel',
    position: 'DEF',
    club: 'North Melbourne',
  },
  member: {
    id: 'member-1',
    userId: 'user-1',
    displayName: 'Statly Dev Tester',
    teamName: 'Statly Dev Tester',
    role: 'OWNER',
    slot: 1,
  },
} satisfies Omit<DraftHistoryPick, 'overall' | 'round'>;

describe('draft history read model helpers', () => {
  it('groups picks into ordered round buckets without losing pick order', () => {
    const rounds = groupPicksByRound([
      { ...basePick, id: 'pick-3', overall: 3, round: 2 },
      { ...basePick, id: 'pick-1', overall: 1, round: 1 },
      { ...basePick, id: 'pick-2', overall: 2, round: 1 },
    ]);

    expect(rounds).toEqual([
      {
        round: 1,
        picks: [
          expect.objectContaining({ id: 'pick-1', overall: 1 }),
          expect.objectContaining({ id: 'pick-2', overall: 2 }),
        ],
      },
      {
        round: 2,
        picks: [expect.objectContaining({ id: 'pick-3', overall: 3 })],
      },
    ]);
  });

  it('bounds API history limits so archive loading stays deliberate', () => {
    expect(parseDraftHistoryLimit(null)).toBe(25);
    expect(parseDraftHistoryLimit('0')).toBe(1);
    expect(parseDraftHistoryLimit('12')).toBe(12);
    expect(parseDraftHistoryLimit('999')).toBe(50);
    expect(parseDraftHistoryLimit('not-a-number')).toBe(25);
  });

  it('calculates completion percentage defensively', () => {
    expect(calculateDraftCompletionPct(0, 0)).toBe(0);
    expect(calculateDraftCompletionPct(2, 4)).toBe(50);
    expect(calculateDraftCompletionPct(5, 4)).toBe(100);
  });

  it('lists only the teams in the draft order, not members who left before it', async () => {
    const user = (id: string) => ({ id, displayName: id, email: null });
    const member = (id: string, draftSlot: number) => ({
      id,
      userId: `user-${id}`,
      teamName: `Team ${id}`,
      role: 'MANAGER',
      draftSlot,
      user: user(`user-${id}`),
    });
    const record = {
      id: 'draft-1',
      leagueId: 'league-1',
      status: 'COMPLETED',
      totalPicks: 2,
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
      startedAt: new Date('2026-06-01T00:00:00.000Z'),
      completedAt: new Date('2026-06-01T01:00:00.000Z'),
      league: {
        name: 'AFL Legends',
        categoriesJson: [],
        settings: { rosterSize: 1, benchSize: 0 },
        members: [member('member-1', 1), member('member-gone', 2), member('member-2', 3)],
      },
      orders: [
        { memberId: 'member-1', slot: 1 },
        { memberId: 'member-2', slot: 2 },
      ],
      picks: [],
    };
    const db = {
      draft: { findFirst: vi.fn().mockResolvedValue(record), findMany: vi.fn() },
    };
    db.draft.findMany.mockResolvedValue([record]);

    const detail = await getDraftHistoryDetail(db as never, 'user-member-1', 'draft-1');
    const list = await getDraftHistoryList(db as never, 'user-member-1');

    expect(detail?.participants.map((participant) => participant.id)).toEqual([
      'member-1',
      'member-2',
    ]);
    expect(detail?.teamCount).toBe(2);
    expect(list.metrics.teamCount).toBe(2);
    expect(detail).toHaveProperty('rounds');
    expect(detail).toHaveProperty('timeline');
    expect(detail).toHaveProperty('positionCounts');
    expect(list.drafts[0]).not.toHaveProperty('rounds');
    expect(list.drafts[0]).not.toHaveProperty('timeline');
    expect(list.drafts[0]).not.toHaveProperty('positionCounts');
  });

  it('shows a past draft with the rounds and categories of its own season', async () => {
    const record = {
      id: 'draft-1',
      leagueId: 'league-1',
      status: 'COMPLETED',
      totalPicks: 4,
      createdAt: new Date('2026-02-01T00:00:00.000Z'),
      startedAt: null,
      completedAt: null,
      season: {
        finalResultJson: {
          version: 1,
          rules: {
            categories: ['goals'],
            categoryDirections: { goals: 'HIGH_WINS' },
            standingsTieBreakCategory: 'goals',
            finalsTeams: 0,
            regularSeasonRounds: 1,
            scoringMode: 'H2H_EACH_CATEGORY',
            leagueFormat: 'STANDARD',
            fixtureVersion: 1,
          },
          ladder: [
            {
              memberId: 'member-1',
              wins: 1,
              losses: 0,
              draws: 0,
              categoryWins: 0,
              categoryLosses: 0,
              categoryDraws: 0,
              pointsFor: 0,
              pointsAgainst: 0,
              tieBreakCategoryTotal: null,
            },
          ],
          finals: [],
          finalsSeeds: null,
          grandFinalMemberIds: null,
          bloodsuckerMemberId: null,
          champion: { outcome: 'LADDER_LEADER', memberId: 'member-1' },
        },
      },
      league: {
        name: 'AFL Legends',
        categoriesJson: ['tackles'],
        settings: { rosterSize: 20, benchSize: 4 },
        members: ['member-1', 'member-2'].map((id, index) => ({
          id,
          userId: `user-${id}`,
          teamName: id,
          role: 'MANAGER',
          draftSlot: index + 1,
          user: { id: `user-${id}`, displayName: id, email: null },
        })),
      },
      orders: [
        { memberId: 'member-1', slot: 1 },
        { memberId: 'member-2', slot: 2 },
      ],
      picks: [],
    };
    const db = { draft: { findFirst: vi.fn().mockResolvedValue(record) } };

    await expect(
      getDraftHistoryDetail(db as never, 'user-member-1', 'draft-1')
    ).resolves.toMatchObject({ totalRounds: 2, selectedCategories: ['goals'] });
  });

  it('carries each team symbol, so the Rosters view shows it before initials', async () => {
    const member = {
      id: 'member-1',
      userId: 'user-1',
      teamName: 'Team One',
      teamLogoUrl: 'https://example.test/one.png',
      teamLogoPositionX: 30,
      teamLogoPositionY: 50,
      teamLogoZoom: 1,
      role: 'MANAGER',
      draftSlot: 1,
      user: { id: 'user-1', displayName: 'One', email: null },
    };
    const record = {
      id: 'draft-1',
      leagueId: 'league-1',
      status: 'COMPLETED',
      totalPicks: 1,
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
      startedAt: new Date('2026-06-01T00:00:00.000Z'),
      completedAt: new Date('2026-06-01T01:00:00.000Z'),
      league: {
        name: 'AFL Legends',
        categoriesJson: [],
        settings: { rosterSize: 1, benchSize: 0 },
        members: [member, { ...member, id: 'member-2', teamLogoUrl: null, draftSlot: 2 }],
      },
      orders: [
        { memberId: 'member-1', slot: 1 },
        { memberId: 'member-2', slot: 2 },
      ],
      picks: [],
    };
    const db = { draft: { findFirst: vi.fn().mockResolvedValue(record), findMany: vi.fn() } };

    const detail = await getDraftHistoryDetail(db as never, 'user-1', 'draft-1');

    expect(detail?.participants[0]).toMatchObject({
      teamLogoUrl: 'https://example.test/one.png',
      teamLogoFraming: { positionX: 30 },
    });
    expect(detail?.participants[1]?.teamLogoUrl).toBeNull();
    expect(detail?.participants[1]).not.toHaveProperty('teamLogoFraming');
  });

  it('keeps logos on the teams and off every pick, in the answer and in the query', async () => {
    const logo = `data:image/webp;base64,${'A'.repeat(200)}`;
    const member = {
      id: 'member-1',
      userId: 'user-1',
      teamName: 'Team One',
      teamLogoUrl: logo,
      teamLogoPositionX: 30,
      teamLogoPositionY: 50,
      teamLogoZoom: 1,
      role: 'MANAGER',
      draftSlot: 1,
      user: { id: 'user-1', displayName: 'One', email: null },
    };
    const pick = (overall: number) => ({
      id: `pick-${overall}`,
      overall,
      round: overall,
      slot: 1,
      auto: false,
      madeAt: new Date('2026-06-01T00:00:00.000Z'),
      memberId: 'member-1',
      member,
      player: { id: `player-${overall}`, name: 'Player', position: 'MID', club: 'Carlton' },
    });
    const record = {
      id: 'draft-1',
      leagueId: 'league-1',
      status: 'COMPLETED',
      totalPicks: 2,
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
      startedAt: null,
      completedAt: null,
      league: {
        name: 'AFL Legends',
        categoriesJson: [],
        settings: { rosterSize: 2, benchSize: 0 },
        members: [member],
      },
      orders: [{ memberId: 'member-1', slot: 1 }],
      picks: [pick(1), pick(2)],
    };
    const findFirst = vi.fn().mockResolvedValue(record);
    const findMany = vi.fn().mockResolvedValue([record]);
    const db = { draft: { findFirst, findMany } };

    const detail = await getDraftHistoryDetail(db as never, 'user-1', 'draft-1');
    const list = await getDraftHistoryList(db as never, 'user-1');

    expect(detail?.timeline[0]?.member).toEqual({
      id: 'member-1',
      userId: 'user-1',
      displayName: 'One',
      teamName: 'Team One',
      role: 'MANAGER',
      slot: 1,
    });
    // Once per team, however many picks the team made.
    expect(JSON.stringify(detail).split(logo)).toHaveLength(2);
    expect(JSON.stringify(list).split(logo)).toHaveLength(2);
    for (const query of [findFirst, findMany]) {
      const pickMember = query.mock.calls[0]?.[0].include.picks.include.member;
      expect(pickMember).toHaveProperty('select');
      expect(pickMember.select).not.toHaveProperty('teamLogoUrl');
    }
  });

  it('supports selected-league scoping at the Prisma read boundary', () => {
    const source = readFileSync(
      join(process.cwd(), 'src/server/draft/readModels/draftHistoryReadModel.ts'),
      'utf8'
    );

    expect(source).toContain('leagueId?: string');
    expect(source).toContain('options.leagueId');
    expect(source).toContain('...(leagueId ? { leagueId } : {})');
    expect(source).toContain('some: { userId, isActive: true }');
  });
});
