import { DraftStatus, LeagueRole } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';

import { loadCommissionerLeagues } from './commissionerReadModel';

const joinedAt = new Date('2026-02-01T00:00:00.000Z');

function member(overrides: Record<string, unknown>) {
  return {
    userId: 'user',
    teamName: 'Team',
    role: LeagueRole.MANAGER,
    isActive: true,
    status: 'ACTIVE',
    isCoCommissioner: false,
    draftSlot: 1,
    joinedAt,
    user: { displayName: 'Manager' },
    ...overrides,
  };
}

/**
 * A client whose last regular round of any league began at `lastRoundStartsAt`, with `reopenedRounds`
 * rounds waiting for a re-score.
 */
function clientFor(leagues: unknown[], lastRoundStartsAt: Date | null = null, reopenedRounds = 0) {
  const findMany = vi.fn().mockResolvedValue(leagues);
  const aggregate = vi.fn().mockResolvedValue({ _max: { startsAt: lastRoundStartsAt } });
  const count = vi.fn().mockResolvedValue(reopenedRounds);
  return {
    findMany,
    client: { league: { findMany }, leagueCompetitionRound: { aggregate, count } },
  };
}

describe('loadCommissionerLeagues', () => {
  it('lists only leagues the user owns, with active members and whether removal is still open', async () => {
    const { findMany, client } = clientFor([
      {
        id: 'league-open',
        name: 'Open League',
        inviteCode: 'OPEN1',
        settings: { maxTeams: 8, competitionStatus: 'SETUP' },
        drafts: [
          {
            status: DraftStatus.SCHEDULED,
            startedAt: null,
            lobbyStatus: 'COUNTDOWN',
            _count: { picks: 0 },
          },
        ],
        members: [
          member({ userId: 'owner', teamName: 'Owner FC', role: LeagueRole.OWNER, draftSlot: 1 }),
          member({ userId: 'gone', teamName: 'Gone FC', isActive: false, status: 'removed' }),
          member({
            userId: 'alpha',
            teamName: 'Alpha FC',
            draftSlot: 2,
            user: null,
            isCoCommissioner: true,
          }),
        ],
      },
      {
        id: 'league-drafted',
        name: 'Drafted League',
        inviteCode: 'DRAFT1',
        settings: { maxTeams: 4 },
        drafts: [
          {
            status: DraftStatus.LIVE,
            startedAt: joinedAt,
            lobbyStatus: 'LIVE',
            _count: { picks: 3 },
          },
        ],
        members: [member({ userId: 'owner', role: LeagueRole.OWNER })],
      },
    ]);

    const leagues = await loadCommissionerLeagues('owner', client);

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { ownerId: 'owner' } }));
    expect(leagues).toEqual([
      {
        id: 'league-open',
        name: 'Open League',
        inviteCode: 'OPEN1',
        maxTeams: 8,
        joinStatus: 'open',
        memberRemovalOpen: true,
        memberRemovalClosedReason: null,
        nextSeason: null,
        members: [
          {
            userId: 'owner',
            teamName: 'Owner FC',
            managerName: 'Manager',
            isOwner: true,
            isCoCommissioner: false,
            joinedAt: joinedAt.toISOString(),
          },
          {
            userId: 'alpha',
            teamName: 'Alpha FC',
            managerName: null,
            isOwner: false,
            isCoCommissioner: true,
            joinedAt: joinedAt.toISOString(),
          },
        ],
      },
      {
        id: 'league-drafted',
        name: 'Drafted League',
        inviteCode: 'DRAFT1',
        maxTeams: 4,
        joinStatus: 'draft_started',
        memberRemovalOpen: false,
        memberRemovalClosedReason: 'Managers can only be removed before the draft starts.',
        nextSeason: null,
        members: [
          {
            userId: 'owner',
            teamName: 'Team',
            managerName: 'Manager',
            isOwner: true,
            isCoCommissioner: false,
            joinedAt: joinedAt.toISOString(),
          },
        ],
      },
    ]);
  });

  it('closes removal once the competition is published, even before the draft starts', async () => {
    const { client } = clientFor([
      {
        id: 'league-published',
        name: 'Published League',
        inviteCode: 'PUB1',
        settings: { maxTeams: 8, competitionStatus: 'PENDING', competitionPublishedAt: joinedAt },
        drafts: [],
        members: [member({ userId: 'owner', role: LeagueRole.OWNER })],
      },
    ]);

    const [league] = await loadCommissionerLeagues('owner', client);

    expect(league).toMatchObject({
      joinStatus: 'competition_published',
      memberRemovalOpen: false,
      memberRemovalClosedReason:
        'The season is published, so managers can no longer be removed or leave.',
    });
  });

  describe('next season', () => {
    const lastRound = new Date('2026-08-20T09:00:00.000Z');
    const finished = (overrides: Record<string, unknown> = {}) => ({
      id: 'league-finished',
      name: 'Finished League',
      inviteCode: 'DONE1',
      activeSeasonId: 'season-2026',
      activeSeason: { year: 2026 },
      settings: { maxTeams: 8, competitionStatus: 'COMPLETE', competitionRulesVersion: 1 },
      drafts: [
        {
          status: DraftStatus.COMPLETED,
          startedAt: joinedAt,
          lobbyStatus: 'CLOSED',
          _count: { picks: 9 },
        },
      ],
      members: [member({ userId: 'owner', role: LeagueRole.OWNER })],
      ...overrides,
    });
    const nextSeasonOf = async (league: unknown, now: string, reopenedRounds = 0) => {
      const { client } = clientFor([league], lastRound, reopenedRounds);
      return (await loadCommissionerLeagues('owner', client, new Date(now)))[0]!.nextSeason;
    };

    it('is offered once the season is complete and its stats can no longer change', async () => {
      await expect(nextSeasonOf(finished(), '2026-12-22T00:00:00.000Z')).resolves.toEqual({
        fromSeasonId: 'season-2026',
        year: 2027,
        availableFrom: null,
      });
    });

    it('names the date it opens while stats can still be corrected', async () => {
      await expect(nextSeasonOf(finished(), '2026-08-25T00:00:00.000Z')).resolves.toMatchObject({
        availableFrom: '2026-09-03T09:00:00.000Z',
      });
    });

    it('is not offered while a finished round is waiting for a re-score', async () => {
      await expect(nextSeasonOf(finished(), '2026-12-22T00:00:00.000Z', 1)).resolves.toBeNull();
    });

    it('is not offered before the season is complete, or without a finished draft', async () => {
      const active = { maxTeams: 8, competitionStatus: 'ACTIVE', competitionRulesVersion: 1 };
      const now = '2026-12-22T00:00:00.000Z';
      await expect(nextSeasonOf(finished({ settings: active }), now)).resolves.toBeNull();
      await expect(nextSeasonOf(finished({ drafts: [] }), now)).resolves.toBeNull();
    });
  });
});
