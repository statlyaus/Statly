import { Prisma, type PrismaClient, type TradeReviewMode } from '@prisma/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const ids = {
  league: 'trade-test-league',
  season: 'trade-test-season',
  settings: 'trade-test-settings',
  commissionerUser: 'trade-test-user-commissioner',
  firstUser: 'trade-test-user-first',
  secondUser: 'trade-test-user-second',
  commissionerMember: 'trade-test-member-commissioner',
  firstMember: 'trade-test-member-first',
  secondMember: 'trade-test-member-second',
  firstPlayer: 'trade-test-player-first',
  firstPlayerAlias: 'trade-test-player-first-retired',
  secondPlayer: 'trade-test-player-second',
  draft: 'trade-test-draft',
} as const;

const now = new Date('2026-07-21T10:00:00.000Z');

type TradeServiceModule = typeof import('@/server/leagues/trades/tradeService');
type TradeReadModelModule = typeof import('@/server/leagues/trades/tradeReadModel');

let prisma: PrismaClient;
let service: TradeServiceModule;
let readModel: TradeReadModelModule;

describe.sequential('league trade service transactions', () => {
  beforeAll(async () => {
    const { PrismaClient } = await import('@prisma/client');
    prisma = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL_TEST });
    await prisma.$connect();
    await deleteFixtures();
    await seedLeague();

    vi.resetModules();
    vi.doMock('@/lib/prisma', () => ({ prisma }));
    service = await import('@/server/leagues/trades/tradeService');
    readModel = await import('@/server/leagues/trades/tradeReadModel');
  }, 60_000);

  afterAll(async () => {
    vi.doUnmock('@/lib/prisma');
    if (prisma) {
      await deleteExtras();
      await deleteFixtures();
    }
    await prisma?.$disconnect();
  });

  beforeEach(async () => {
    vi.unstubAllEnvs();
    await resetTradeState();
  });

  it('refuses a proposal until the league draft is complete', async () => {
    await setDraftStatus('LIVE');

    await expect(createTrade()).rejects.toMatchObject({
      code: 'DRAFT_NOT_COMPLETE',
      status: 409,
      message: 'Adds, waiver claims and trades open once the league draft is complete.',
    });
    const readTradeCentre = () =>
      readModel.loadAuthorizedLeagueTradeCentre({ leagueId: ids.league, userId: ids.firstUser });
    await expect(readTradeCentre()).resolves.toMatchObject({
      closedReason: 'Adds, waiver claims and trades open once the league draft is complete.',
    });
    await setDraftStatus('COMPLETED');
    await expect(readTradeCentre()).resolves.not.toHaveProperty('closedReason');
    await expect(prisma.leagueTradeThread.count({ where: { leagueId: ids.league } })).resolves.toBe(
      0
    );
    await expect(
      prisma.leagueTradeCommand.count({ where: { leagueId: ids.league } })
    ).resolves.toBe(0);
  });

  it('refuses acceptance and counters while the league draft is not complete', async () => {
    const created = await createTrade();
    await setDraftStatus('PAUSED');

    await expect(
      service.executeLeagueTradeAction(
        ids.league,
        ids.secondUser,
        created.threadId,
        { action: 'accept', expectedVersion: 0, idempotencyKey: 'accept-draft-open-0001' },
        now
      )
    ).rejects.toMatchObject({ code: 'DRAFT_NOT_COMPLETE', status: 409 });
    await expect(
      service.executeLeagueTradeAction(
        ids.league,
        ids.secondUser,
        created.threadId,
        {
          action: 'counter',
          expectedVersion: 0,
          sendingPlayerIds: [ids.secondPlayer],
          receivingPlayerIds: [ids.firstPlayer],
          idempotencyKey: 'counter-draft-open-0001',
        },
        now
      )
    ).rejects.toMatchObject({ code: 'DRAFT_NOT_COMPLETE', status: 409 });
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.firstMember);
    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: created.threadId } })
    ).resolves.toMatchObject({ status: 'OPEN', version: 0 });

    // Withdrawing is not a transaction, so the proposer can still take the offer back.
    await expect(
      service.executeLeagueTradeAction(
        ids.league,
        ids.firstUser,
        created.threadId,
        { action: 'withdraw', expectedVersion: 0, idempotencyKey: 'withdraw-draft-open-0001' },
        now
      )
    ).resolves.toMatchObject({ status: 'WITHDRAWN' });
  });

  it('rejects a proposal that spoofs player ownership and rolls back its command', async () => {
    await expect(
      service.createLeagueTrade(
        ids.league,
        ids.firstUser,
        createInput({
          sendingPlayerIds: [ids.secondPlayer],
          receivingPlayerIds: [ids.firstPlayer],
        }),
        now
      )
    ).rejects.toMatchObject({ code: 'ROSTER_CHANGED', status: 409 });

    await expect(prisma.leagueTradeThread.count({ where: { leagueId: ids.league } })).resolves.toBe(
      0
    );
    await expect(
      prisma.leagueTradeCommand.count({ where: { leagueId: ids.league } })
    ).resolves.toBe(0);
  });

  it('returns the original result for a repeated idempotency key', async () => {
    const input = createInput();

    const first = await service.createLeagueTrade(ids.league, ids.firstUser, input, now);
    const replay = await service.createLeagueTrade(ids.league, ids.firstUser, input, now);

    expect(replay).toEqual(first);
    await expect(prisma.leagueTradeThread.count({ where: { leagueId: ids.league } })).resolves.toBe(
      1
    );
    await expect(
      prisma.leagueTradeOffer.count({ where: { thread: { leagueId: ids.league } } })
    ).resolves.toBe(1);
    await expect(
      prisma.leagueTradeCommand.count({ where: { leagueId: ids.league } })
    ).resolves.toBe(1);
  });

  it('resolves a retired player alias before validating trade ownership', async () => {
    const created = await service.createLeagueTrade(
      ids.league,
      ids.firstUser,
      createInput({ sendingPlayerIds: [ids.firstPlayerAlias] }),
      now
    );

    await expect(
      prisma.leagueTradePlayer.findFirstOrThrow({ where: { offerId: created.offerId } })
    ).resolves.toMatchObject({ playerId: ids.firstPlayer });
  });

  it('trades a player whose roster row still holds an alias of a merged player', async () => {
    const aliasId = await addPlayer('alias-row', ids.firstMember);
    const canonicalId = `${EXTRA}player-alias-canonical`;
    await prisma.player.create({
      data: { id: canonicalId, name: 'Merged Player', club: 'CCC', position: 'DEF' },
    });
    await prisma.playerExternalIdentity.create({
      data: { playerId: canonicalId, provider: 'statly-legacy', externalId: aliasId },
    });

    const created = await createTrade({
      sendingPlayerIds: [aliasId],
      idempotencyKey: 'create-alias-row-01',
    });
    await expect(
      act(ids.secondUser, created.threadId, 'accept', created.version, 'accept-alias-row-01')
    ).resolves.toMatchObject({ status: 'COMPLETED' });
    await expect(ownerOf(aliasId)).resolves.toBe(ids.secondMember);
  });

  it('persists immutable player identity snapshots with an offer', async () => {
    const created = await createTrade();
    await prisma.player.update({
      where: { id: ids.firstPlayer },
      data: { name: 'Renamed Player', club: 'ZZZ', position: 'DEF' },
    });

    const storedPlayer = await prisma.leagueTradePlayer.findFirstOrThrow({
      where: { offerId: created.offerId, playerId: ids.firstPlayer },
    });

    expect(storedPlayer).toMatchObject({
      playerNameSnapshot: 'First Player',
      playerClubSnapshot: 'AAA',
      playerPositionSnapshot: 'MID',
    });
    const sent = await readModel.loadAuthorizedLeagueTradeCentre({
      leagueId: ids.league,
      userId: ids.firstUser,
      view: 'sent',
    });
    expect(sent.trades[0]?.currentOffer.players).toContainEqual(
      expect.objectContaining({
        id: ids.firstPlayer,
        name: 'First Player',
        club: 'AAA',
        position: 'MID',
      })
    );

    await prisma.player.update({
      where: { id: ids.firstPlayer },
      data: { name: 'First Player', club: 'AAA', position: 'MID' },
    });
  });

  it('scopes the read model to the authenticated manager and rejects outsiders', async () => {
    await createTrade();

    const sent = await readModel.loadAuthorizedLeagueTradeCentre({
      leagueId: ids.league,
      userId: ids.firstUser,
      view: 'sent',
    });
    const inbox = await readModel.loadAuthorizedLeagueTradeCentre({
      leagueId: ids.league,
      userId: ids.secondUser,
      view: 'inbox',
    });

    expect(sent.trades).toHaveLength(1);
    expect(sent.trades[0]?.allowedActions).toEqual(['withdraw']);
    expect(inbox.trades).toHaveLength(1);
    expect(inbox.trades[0]?.allowedActions).toEqual(['accept', 'decline', 'counter']);
    expect(inbox.teams.find((team) => team.isViewer)?.memberId).toBe(ids.secondMember);
    expect(inbox.playerStats.context.basis).toBe('PER_GAME');
    expect(inbox.teams.some((team) => 'userId' in team)).toBe(false);
    await expect(
      readModel.loadAuthorizedLeagueTradeCentre({
        leagueId: ids.league,
        userId: 'not-a-league-member',
      })
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });
  });

  it('answers one named trade only to managers who can see it', async () => {
    const seen = async (userId: string, tradeId: string) => {
      const { trades } = await readModel.loadAuthorizedLeagueTradeCentre({
        leagueId: ids.league,
        userId,
        tradeId,
      });
      return trades.map(({ id }) => id);
    };
    const outside = await addTeam('outside');
    await setReviewMode('ADMIN');
    const { threadId, version } = await createTrade();
    expect(await seen(ids.firstUser, threadId)).toEqual([threadId]);
    expect(await seen(ids.secondUser, threadId)).toEqual([threadId]);
    // A private offer between two other managers.
    expect(await seen(ids.commissionerUser, threadId)).toEqual([]);
    expect(await seen(outside.userId, threadId)).toEqual([]);

    await act(ids.secondUser, threadId, 'accept', version, 'accept-named-0001');
    expect(await seen(ids.commissionerUser, threadId)).toEqual([threadId]);
    expect(await seen(outside.userId, threadId)).toEqual([]);
    await prisma.leagueTradeThread.update({
      where: { id: threadId },
      data: { status: 'PENDING_VETO_REVIEW' },
    });
    expect(await seen(outside.userId, threadId)).toEqual([threadId]);
  });

  it('changes the trade revision only for managers who can see the trade', async () => {
    const revisions = async () => {
      const [commissioner, first, second] = await Promise.all(
        [ids.commissionerUser, ids.firstUser, ids.secondUser].map(async (userId) => {
          const result = await readModel.loadAuthorizedLeagueTradeRevision({
            leagueId: ids.league,
            userId,
          });
          return result.revision;
        })
      );
      return { commissioner, first, second };
    };
    await setReviewMode('ADMIN');
    const initial = await revisions();

    const created = await createTrade();
    const proposed = await revisions();
    expect(proposed.first).not.toBe(initial.first);
    expect(proposed.second).not.toBe(initial.second);
    // A private offer between two other managers must not reveal itself to the commissioner.
    expect(proposed.commissioner).toBe(initial.commissioner);

    // The snapshot carries the revision it was read at, so a poll returning it means "no change".
    const inbox = await readModel.loadAuthorizedLeagueTradeCentre({
      leagueId: ids.league,
      userId: ids.secondUser,
      view: 'inbox',
    });
    expect(inbox.revision).toBe(proposed.second);

    await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      { action: 'accept', expectedVersion: created.version, idempotencyKey: 'accept-rev-0001' },
      now
    );
    const accepted = await revisions();
    expect(accepted.first).not.toBe(proposed.first);
    expect(accepted.second).not.toBe(proposed.second);
    // Now pending commissioner review, so it is in the commissioner's Review view.
    expect(accepted.commissioner).not.toBe(proposed.commissioner);
    await expect(
      readModel.loadAuthorizedLeagueTradeRevision({ leagueId: ids.league, userId: 'not-a-member' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });
  });

  it('authorizes cache invalidation only for active members in the active season', async () => {
    await expect(service.authorizeLeagueTradeAccess(ids.league, ids.firstUser)).resolves.toBe(
      ids.league
    );
    await expect(
      service.authorizeLeagueTradeAccess(ids.league, 'not-a-league-member')
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    await prisma.league.update({
      where: { id: ids.league },
      data: { activeSeasonId: null },
    });

    await expect(
      service.authorizeLeagueTradeAccess(ids.league, ids.firstUser)
    ).rejects.toMatchObject({ code: 'INVALID_STATE', status: 409 });
  });

  it('rejects malformed pagination cursors deliberately', async () => {
    await expect(
      readModel.loadAuthorizedLeagueTradeCentre({
        leagueId: ids.league,
        userId: ids.firstUser,
        cursor: 'not-a-valid-cursor',
      })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT', status: 400 });
  });

  it('conflicts when an idempotency key is reused with a changed payload', async () => {
    const input = createInput();
    await service.createLeagueTrade(ids.league, ids.firstUser, input, now);

    await expect(
      service.createLeagueTrade(
        ids.league,
        ids.firstUser,
        { ...input, message: 'A materially different offer' },
        now
      )
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT', status: 409 });

    await expect(prisma.leagueTradeThread.count({ where: { leagueId: ids.league } })).resolves.toBe(
      1
    );
  });

  it('allows an even exchange when legacy rosters already exceed the configured limit', async () => {
    await prisma.leagueSettings.update({
      where: { id: ids.settings },
      data: { rosterSize: 0 },
    });

    const created = await createTrade();

    expect(created).toMatchObject({ status: 'OPEN', version: 0 });
  });

  it('accepts a NONE-review trade atomically and cannot apply the exchange twice', async () => {
    const created = await createTrade();
    const acceptInput = {
      action: 'accept' as const,
      expectedVersion: created.version,
      idempotencyKey: 'accept-none-0001',
    };

    const accepted = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      acceptInput,
      now
    );
    const replay = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      acceptInput,
      now
    );

    expect(accepted).toMatchObject({ status: 'COMPLETED', version: 1 });
    expect(replay).toEqual(accepted);
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.secondMember);
    await expect(ownerOf(ids.secondPlayer)).resolves.toBe(ids.firstMember);

    await expect(
      service.executeLeagueTradeAction(
        ids.league,
        ids.secondUser,
        created.threadId,
        { ...acceptInput, idempotencyKey: 'accept-none-0002' },
        now
      )
    ).rejects.toMatchObject({ code: 'STALE_VERSION', status: 409 });

    await expect(
      prisma.leagueTradeEvent.count({
        where: { eventType: 'COMPLETED', thread: { leagueId: ids.league } },
      })
    ).resolves.toBe(1);
  });

  it('moves both players to their new owners once a trade commits', async () => {
    const created = await createTrade();
    await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      { action: 'accept', expectedVersion: created.version, idempotencyKey: 'accept-proj-0001' },
      now
    );

    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.secondMember);
    await expect(ownerOf(ids.secondPlayer)).resolves.toBe(ids.firstMember);
  });

  it('posts a completed trade to league Activity once, and an offer never', async () => {
    const posts = () =>
      prisma.socialMessage.findMany({
        where: { leagueId: ids.league, relatedEntityType: 'TRADE_COMPLETED' },
        select: { content: true, relatedEntityId: true },
      });
    const created = await createTrade();
    await expect(posts()).resolves.toEqual([]);

    const accept = () =>
      service.executeLeagueTradeAction(
        ids.league,
        ids.secondUser,
        created.threadId,
        { action: 'accept', expectedVersion: created.version, idempotencyKey: 'accept-post-0001' },
        now
      );
    await accept();
    await accept();

    await expect(posts()).resolves.toEqual([
      {
        content: expect.stringMatching(/^.+ traded .+ to .+ for .+\.$/u),
        relatedEntityId: created.threadId,
      },
    ]);
  });

  it('moves the players only when a due VETO trade completes', async () => {
    await setReviewMode('VETO', 3);
    const created = await createTrade();
    await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      { action: 'accept', expectedVersion: created.version, idempotencyKey: 'accept-proj-veto-01' },
      now
    );
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.firstMember);
    await expect(ownerOf(ids.secondPlayer)).resolves.toBe(ids.secondMember);

    await service.processDueLeagueTrades(new Date(now.getTime() + 25 * 60 * 60 * 1000));

    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.secondMember);
    await expect(ownerOf(ids.secondPlayer)).resolves.toBe(ids.firstMember);
  });

  it('invalidates an accepted offer when ownership changed after proposal', async () => {
    const created = await createTrade();
    await prisma.leagueRosterPlayer.update({
      where: {
        leagueId_playerId: { leagueId: ids.league, playerId: ids.firstPlayer },
      },
      data: { memberId: ids.commissionerMember },
    });

    const result = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-stale-0001',
      },
      now
    );

    expect(result).toMatchObject({ status: 'INVALIDATED', version: 1 });
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.commissionerMember);
    await expect(ownerOf(ids.secondPlayer)).resolves.toBe(ids.secondMember);
  });

  it('closes an open offer when one of its players is dropped', async () => {
    const created = await createTrade();
    const { dropRosterPlayerInTransaction } = await import('@/server/rosters/rosterDrop');

    await prisma.$transaction((tx) =>
      dropRosterPlayerInTransaction(tx, {
        leagueId: ids.league,
        memberId: ids.firstMember,
        playerId: ids.firstPlayer,
        earlierRounds: [],
        now,
      })
    );

    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: created.threadId } })
    ).resolves.toMatchObject({ status: 'INVALIDATED' });
    await expect(
      prisma.leagueTradeOutboxEvent.count({
        where: { threadId: created.threadId, eventType: 'trade:invalidated' },
      })
    ).resolves.toBe(1);
  });

  it('tells the other coach about each step of a trade in the bell, and never a third coach', async () => {
    const { threadId, version } = await createTrade();
    const link = (view: string) =>
      `/leagues/${ids.league}?tab=trades&tradeView=${view}&tradeId=${threadId}`;

    expect(await bellOf(ids.secondUser)).toEqual([
      ['First Team sent you a trade offer', link('inbox'), 'unread'],
    ]);
    expect(await bellOf(ids.firstUser)).toEqual([]);

    await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      threadId,
      {
        action: 'counter',
        expectedVersion: version,
        sendingPlayerIds: [ids.secondPlayer],
        receivingPlayerIds: [ids.firstPlayer],
        idempotencyKey: 'counter-notices-0001',
      },
      now
    );
    expect(await bellOf(ids.firstUser)).toEqual([
      ['Second Team sent you a counter-offer', link('inbox'), 'unread'],
    ]);
    // Answering an offer reads its notice, and the link follows the trade to where it is now.
    expect(await bellOf(ids.secondUser)).toEqual([
      ['First Team sent you a trade offer', link('sent'), 'read'],
    ]);

    await act(ids.firstUser, threadId, 'accept', version + 1, 'accept-notices-0001');
    expect((await bellOf(ids.secondUser))[0]).toEqual([
      'First Team accepted your trade. The players have swapped teams',
      link('history'),
      'unread',
    ]);
    expect(await bellOf(ids.commissionerUser)).toEqual([]);
  });

  it('tells both coaches when their trade can no longer go ahead, unless trade alerts are off', async () => {
    await createTrade();
    await prisma.leagueMember.update({
      where: { id: ids.secondMember },
      data: { notificationSettingsJson: { tradePush: false } },
    });
    const { dropRosterPlayerInTransaction } = await import('@/server/rosters/rosterDrop');
    await prisma.$transaction((tx) =>
      dropRosterPlayerInTransaction(tx, {
        leagueId: ids.league,
        memberId: ids.firstMember,
        playerId: ids.firstPlayer,
        earlierRounds: [],
        now,
      })
    );

    expect((await bellOf(ids.firstUser)).map(([title]) => title)).toEqual([
      'Your trade with Second Team can no longer go ahead',
    ]);
    expect((await bellOf(ids.secondUser)).map(([title]) => title)).toEqual([
      'First Team sent you a trade offer',
    ]);
  });

  it('queues a phone alert and an email for both coaches when a drop ends their trade', async () => {
    vi.stubEnv('NOTIFICATION_UNSUBSCRIBE_SECRET', 'test-secret');
    const { threadId } = await createTrade();
    await addPhones(ids.firstUser, ids.secondUser);
    await dropFirstPlayer();

    const key = `trade:${threadId}:v1`;
    expect(await queuedMessages()).toEqual([
      ['EMAIL', ids.firstUser, `${key}:${ids.firstUser}`, 'PENDING'],
      ['EMAIL', ids.secondUser, `${key}:${ids.secondUser}`, 'PENDING'],
      ['PUSH', ids.firstUser, key, 'PENDING'],
      ['PUSH', ids.secondUser, key, 'PENDING'],
    ]);
  });

  it('keeps the drop and the phone alerts when the emails cannot be queued', async () => {
    vi.stubEnv('NOTIFICATION_UNSUBSCRIBE_SECRET', '');
    vi.stubEnv('CRON_SECRET', '');
    const { threadId } = await createTrade();
    await addPhones(ids.firstUser);
    await dropFirstPlayer();

    await expect(statusOf(threadId)).resolves.toBe('INVALIDATED');
    expect((await queuedMessages()).map(([channel]) => channel)).toEqual(['PUSH']);
  });

  it('leaves out a coach who has left and one who turned trade messages off', async () => {
    vi.stubEnv('NOTIFICATION_UNSUBSCRIBE_SECRET', 'test-secret');
    await createTrade();
    await addPhones(ids.firstUser, ids.secondUser);
    await deactivateMember(ids.secondMember);
    await prisma.leagueMember.update({
      where: { id: ids.firstMember },
      data: { notificationSettingsJson: { tradePush: false, tradeAlerts: false } },
    });
    await dropFirstPlayer();

    expect(await queuedMessages()).toEqual([]);
  });

  it('tells each commissioner a trade needs their decision, until it is made', async () => {
    await setReviewMode('ADMIN');
    const helper = await addTeam('co-commissioner');
    const quiet = await addTeam('quiet-commissioner');
    const coach = await addTeam('coach');
    await prisma.leagueMember.updateMany({
      where: { id: { in: [helper.memberId, quiet.memberId] } },
      data: { isCoCommissioner: true },
    });
    await prisma.leagueMember.update({
      where: { id: quiet.memberId },
      data: { notificationSettingsJson: { tradePush: false } },
    });

    const { threadId, version } = await createTrade();
    expect(await bellOf(ids.commissionerUser)).toEqual([]);
    await act(ids.secondUser, threadId, 'accept', version, 'accept-commissioner-01');

    const link = (view: string) =>
      `/leagues/${ids.league}?tab=trades&tradeView=${view}&tradeId=${threadId}`;
    const waiting = [
      'First Team and Second Team agreed to a trade. It needs your decision',
      link('review'),
      'unread',
    ];
    expect(await bellOf(ids.commissionerUser)).toEqual([waiting]);
    expect(await bellOf(helper.userId)).toEqual([waiting]);
    expect(await bellOf(quiet.userId)).toEqual([]);
    expect(await bellOf(coach.userId)).toEqual([]);

    await act(ids.commissionerUser, threadId, 'approve', version + 1, 'approve-commissioner-1');
    const decided = [
      'The trade between First Team and Second Team no longer needs your decision',
      link('history'),
      'read',
    ];
    expect(await bellOf(ids.commissionerUser)).toEqual([decided]);
    expect(await bellOf(helper.userId)).toEqual([decided]);
  });

  it('clears the notice when the review time ends with no decision', async () => {
    await setReviewMode('ADMIN');
    const { threadId, version } = await createTrade();
    await act(ids.secondUser, threadId, 'accept', version, 'accept-undecided-01');
    await service.processDueLeagueTrades(new Date(now.getTime() + 25 * 60 * 60 * 1000));

    await expect(statusOf(threadId)).resolves.toBe('COMPLETED');
    expect((await bellOf(ids.commissionerUser)).map(([, , read]) => read)).toEqual(['read']);
  });

  it('tells both coaches what the commissioner decided', async () => {
    await setReviewMode('ADMIN');
    const { threadId, version } = await createTrade();
    await act(ids.secondUser, threadId, 'accept', version, 'accept-review-notice-01');
    await act(ids.commissionerUser, threadId, 'approve', version + 1, 'approve-review-notice');

    expect((await bellOf(ids.firstUser)).map(([title]) => title)).toEqual([
      'The commissioner approved your trade with Second Team. The players have swapped teams',
      'Second Team accepted your trade. The commissioner has to approve it',
    ]);
    expect((await bellOf(ids.secondUser)).map(([title]) => title)).toEqual([
      'The commissioner approved your trade with First Team. The players have swapped teams',
      'First Team sent you a trade offer',
    ]);
  });

  it('invalidates instead of starting a review when a VETO trade can no longer complete', async () => {
    await setReviewMode('VETO', 3);
    const created = await createTrade();
    await prisma.leagueRosterPlayer.update({
      where: {
        leagueId_playerId: { leagueId: ids.league, playerId: ids.firstPlayer },
      },
      data: { memberId: ids.commissionerMember },
    });

    const result = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-stale-veto-01',
      },
      now
    );

    expect(result).toMatchObject({ status: 'INVALIDATED', version: 1 });
    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: created.threadId } })
    ).resolves.toMatchObject({ status: 'INVALIDATED', reviewEndsAt: null });
  });

  it('creates an immutable next offer when the recipient counters', async () => {
    const created = await createTrade({ message: 'Opening offer' });

    const countered = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'counter',
        expectedVersion: created.version,
        idempotencyKey: 'counter-offer-0001',
        sendingPlayerIds: [ids.secondPlayer],
        receivingPlayerIds: [ids.firstPlayer],
        message: 'Counter offer',
      },
      now
    );
    const offers = await prisma.leagueTradeOffer.findMany({
      where: { threadId: created.threadId },
      orderBy: { sequence: 'asc' },
      include: { players: true },
    });

    expect(countered).toMatchObject({ status: 'OPEN', version: 1 });
    expect(countered.offerId).not.toBe(created.offerId);
    expect(offers).toHaveLength(2);
    expect(offers[0]).toMatchObject({
      id: created.offerId,
      sequence: 1,
      status: 'SUPERSEDED',
      message: 'Opening offer',
    });
    expect(offers[1]).toMatchObject({
      id: countered.offerId,
      sequence: 2,
      status: 'PROPOSED',
      proposerMemberId: ids.secondMember,
      recipientMemberId: ids.firstMember,
      message: 'Counter offer',
    });
    expect(offers[0].players).toHaveLength(2);
    expect(offers[1].players).toHaveLength(2);

    const inbox = await readModel.loadAuthorizedLeagueTradeCentre({
      leagueId: ids.league,
      userId: ids.firstUser,
      view: 'inbox',
    });
    expect(inbox.trades[0]?.offerHistory).toMatchObject([
      { sequence: 2, status: 'PENDING', message: 'Counter offer' },
      { sequence: 1, status: 'COUNTERED', message: 'Opening offer' },
    ]);
    expect(inbox.trades[0]?.offerHistory.every((offer) => offer.players.length === 2)).toBe(true);
  });

  it('rejects client expiry overrides and caps server-owned expiry at the league deadline', async () => {
    const deadline = new Date(now.getTime() + 90 * 60 * 1000);
    await prisma.leagueSettings.update({
      where: { id: ids.settings },
      data: { tradeOfferExpiryHours: 2, tradeDeadline: deadline },
    });

    await expect(
      createTrade({ expiresAt: new Date(now.getTime() - 60_000).toISOString() })
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    const created = await createTrade();
    await expect(
      prisma.leagueTradeOffer.findUniqueOrThrow({ where: { id: created.offerId } })
    ).resolves.toMatchObject({ expiresAt: deadline });

    await prisma.leagueSettings.update({
      where: { id: ids.settings },
      data: { tradeDeadline: null },
    });
    const counteredAt = new Date(now.getTime() + 60_000);
    await expect(
      service.executeLeagueTradeAction(
        ids.league,
        ids.secondUser,
        created.threadId,
        {
          action: 'counter',
          expectedVersion: created.version,
          idempotencyKey: 'counter-expiry-invalid-0001',
          sendingPlayerIds: [ids.secondPlayer],
          receivingPlayerIds: [ids.firstPlayer],
          expiresAt: new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        },
        counteredAt
      )
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

    const countered = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'counter',
        expectedVersion: created.version,
        idempotencyKey: 'counter-expiry-0001',
        sendingPlayerIds: [ids.secondPlayer],
        receivingPlayerIds: [ids.firstPlayer],
      },
      counteredAt
    );

    await expect(
      prisma.leagueTradeOffer.findUniqueOrThrow({ where: { id: countered.offerId } })
    ).resolves.toMatchObject({
      expiresAt: new Date(counteredAt.getTime() + 2 * 60 * 60 * 1000),
    });
  });

  it('invalidates an open trade instead of allowing a counter after a participant leaves', async () => {
    const created = await createTrade();
    await deactivateMember(ids.firstMember);

    const result = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'counter',
        expectedVersion: created.version,
        idempotencyKey: 'counter-inactive-0001',
        sendingPlayerIds: [ids.secondPlayer],
        receivingPlayerIds: [ids.firstPlayer],
      },
      now
    );

    expect(result).toMatchObject({ status: 'INVALIDATED', version: 1 });
    await expect(
      prisma.leagueTradeOffer.count({ where: { threadId: created.threadId } })
    ).resolves.toBe(1);
    await expect(
      prisma.leagueTradeEvent.findFirstOrThrow({
        where: { threadId: created.threadId, eventType: 'INVALIDATED' },
      })
    ).resolves.toMatchObject({ reasonCode: 'PARTICIPANT_INACTIVE' });
  });

  it('holds an ADMIN trade until a commissioner approves it', async () => {
    await setReviewMode('ADMIN');
    const created = await createTrade();

    const accepted = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-admin-0001',
      },
      now
    );

    expect(accepted).toMatchObject({ status: 'PENDING_ADMIN_REVIEW', version: 1 });
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.firstMember);
    await expect(ownerOf(ids.secondPlayer)).resolves.toBe(ids.secondMember);

    const [participantReview, commissionerReview] = await Promise.all([
      readModel.loadAuthorizedLeagueTradeCentre({
        leagueId: ids.league,
        userId: ids.firstUser,
        view: 'review',
      }),
      readModel.loadAuthorizedLeagueTradeCentre({
        leagueId: ids.league,
        userId: ids.commissionerUser,
        view: 'review',
      }),
    ]);
    expect(participantReview.trades).toHaveLength(1);
    expect(participantReview.trades[0]?.allowedActions).toEqual([]);
    expect(participantReview.counts.review).toBe(1);
    expect(commissionerReview.trades).toHaveLength(1);
    expect(commissionerReview.trades[0]?.allowedActions).toEqual(['approve', 'reject']);

    const approved = await service.executeLeagueTradeAction(
      ids.league,
      ids.commissionerUser,
      created.threadId,
      {
        action: 'approve',
        expectedVersion: accepted.version,
        idempotencyKey: 'approve-admin-0001',
      },
      now
    );

    expect(approved).toMatchObject({ status: 'COMPLETED', version: 2 });
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.secondMember);
    await expect(ownerOf(ids.secondPlayer)).resolves.toBe(ids.firstMember);

    const participantHistory = await readModel.loadAuthorizedLeagueTradeCentre({
      leagueId: ids.league,
      userId: ids.firstUser,
      view: 'history',
    });
    expect(participantHistory.trades).toHaveLength(1);
    expect(participantHistory.trades[0]).toMatchObject({
      id: created.threadId,
      status: 'COMPLETED',
    });
    const commissionerHistory = await readModel.loadAuthorizedLeagueTradeCentre({
      leagueId: ids.league,
      userId: ids.commissionerUser,
      view: 'history',
    });
    expect(commissionerHistory.trades).toHaveLength(0);
  });

  it('surfaces a sanitized commissioner rejection reason in terminal audit history', async () => {
    await setReviewMode('ADMIN');
    const created = await createTrade();
    const accepted = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-admin-reject-0001',
      },
      now
    );

    await service.executeLeagueTradeAction(
      ids.league,
      ids.commissionerUser,
      created.threadId,
      {
        action: 'reject',
        expectedVersion: accepted.version,
        idempotencyKey: 'reject-admin-0001',
        reason: '  Competitive balance\nrequires   review.  ',
      },
      now
    );

    const history = await readModel.loadAuthorizedLeagueTradeCentre({
      leagueId: ids.league,
      userId: ids.firstUser,
      view: 'history',
    });
    expect(history.trades).toHaveLength(1);
    expect(history.trades[0]).toMatchObject({
      status: 'COMMISSIONER_REJECTED',
      allowedActions: [],
    });
    expect(history.trades[0]?.events.find((event) => event.type === 'REJECTED')).toMatchObject({
      reasonCode: 'COMMISSIONER_REJECTED',
      reason: 'Competitive balance requires review.',
    });
  });

  it('invalidates an ADMIN trade when a participant leaves before commissioner approval', async () => {
    await setReviewMode('ADMIN');
    const created = await createTrade();
    const accepted = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-admin-inactive-0001',
      },
      now
    );
    await deactivateMember(ids.firstMember);

    const approved = await service.executeLeagueTradeAction(
      ids.league,
      ids.commissionerUser,
      created.threadId,
      {
        action: 'approve',
        expectedVersion: accepted.version,
        idempotencyKey: 'approve-admin-inactive-0001',
      },
      now
    );

    expect(approved).toMatchObject({ status: 'INVALIDATED', version: 2 });
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.firstMember);
    await expect(ownerOf(ids.secondPlayer)).resolves.toBe(ids.secondMember);
  });

  it('resolves a VETO trade without moving players when its threshold is reached', async () => {
    await setReviewMode('VETO', 1);
    const created = await createTrade();
    const accepted = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-veto-0001',
      },
      now
    );

    expect(accepted).toMatchObject({ status: 'PENDING_VETO_REVIEW', version: 1 });
    const vetoed = await service.executeLeagueTradeAction(
      ids.league,
      ids.commissionerUser,
      created.threadId,
      {
        action: 'veto',
        expectedVersion: accepted.version,
        idempotencyKey: 'cast-veto-0001',
      },
      new Date(now.getTime() + 60_000)
    );

    expect(vetoed).toMatchObject({ status: 'VETOED', version: 2 });
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.firstMember);
    await expect(ownerOf(ids.secondPlayer)).resolves.toBe(ids.secondMember);
    await expect(
      prisma.leagueTradeVeto.count({ where: { offerId: created.offerId } })
    ).resolves.toBe(1);
  });

  it("sends a commissioner's own ADMIN trade to a veto vote when it is accepted", async () => {
    await setReviewMode('ADMIN');
    await prisma.leagueRosterPlayer.update({
      where: { leagueId_playerId: { leagueId: ids.league, playerId: ids.firstPlayer } },
      data: { memberId: ids.commissionerMember },
    });
    const created = await service.createLeagueTrade(
      ids.league,
      ids.commissionerUser,
      createInput({ idempotencyKey: 'create-own-trade-0001' }),
      now
    );
    const accepted = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-own-trade-0001',
      },
      now
    );

    expect(accepted).toMatchObject({ status: 'PENDING_VETO_REVIEW', version: 1 });
    await expect(
      prisma.leagueTradeOffer.findUniqueOrThrow({ where: { id: created.offerId } })
    ).resolves.toMatchObject({ reviewMode: 'VETO' });
    const vetoed = await service.executeLeagueTradeAction(
      ids.league,
      ids.firstUser,
      created.threadId,
      {
        action: 'veto',
        expectedVersion: accepted.version,
        idempotencyKey: 'veto-own-trade-0001',
      },
      now
    );
    expect(vetoed).toMatchObject({ status: 'VETOED' });
  });

  it('blocks a VETO trade with fewer vetoes than the setting when fewer teams can vote', async () => {
    await setReviewMode('VETO', 3);
    const created = await createTrade();
    const accepted = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-veto-cap-0001',
      },
      now
    );
    const vetoed = await service.executeLeagueTradeAction(
      ids.league,
      ids.commissionerUser,
      created.threadId,
      {
        action: 'veto',
        expectedVersion: accepted.version,
        idempotencyKey: 'veto-cap-0001',
      },
      now
    );

    expect(vetoed).toMatchObject({ status: 'VETOED' });
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.firstMember);
    const review = await readModel.loadAuthorizedLeagueTradeCentre({
      leagueId: ids.league,
      userId: ids.firstUser,
      view: 'history',
    });
    expect(review.rules.vetoThreshold).toBe(1);
    expect(review.trades[0]?.currentOffer.vetoThreshold).toBe(1);
  });

  it('refuses to complete an accepted trade while a bite on either team is waiting (BR-30)', async () => {
    const created = await createTrade();
    await grantBite(ids.firstMember);

    await expect(
      service.executeLeagueTradeAction(
        ids.league,
        ids.secondUser,
        created.threadId,
        {
          action: 'accept',
          expectedVersion: created.version,
          idempotencyKey: 'accept-bitten-0001',
        },
        now
      )
    ).rejects.toMatchObject({ code: 'BITE_PENDING', status: 409 });
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.firstMember);
    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: created.threadId } })
    ).resolves.toMatchObject({ status: 'OPEN', version: 0 });
  });

  it('refuses commissioner approval while a bite on either team is waiting (BR-30)', async () => {
    await setReviewMode('ADMIN');
    const created = await createTrade();
    const accepted = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-admin-bitten-0001',
      },
      now
    );
    await grantBite(ids.firstMember);

    await expect(
      service.executeLeagueTradeAction(
        ids.league,
        ids.commissionerUser,
        created.threadId,
        {
          action: 'approve',
          expectedVersion: accepted.version,
          idempotencyKey: 'approve-admin-bitten-0001',
        },
        now
      )
    ).rejects.toMatchObject({ code: 'BITE_PENDING', status: 409 });
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.firstMember);
  });

  it('holds a due VETO trade while a bite is waiting and completes it once the bite is done', async () => {
    await setReviewMode('VETO', 3);
    const created = await createTrade();
    await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-veto-bitten-0001',
      },
      now
    );
    await grantBite(ids.secondMember);
    const due = new Date(now.getTime() + 25 * 60 * 60 * 1000);

    await expect(service.processDueLeagueTrades(due)).resolves.toBe(0);
    await expect(ownerOf(ids.secondPlayer)).resolves.toBe(ids.secondMember);
    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: created.threadId } })
    ).resolves.toMatchObject({ status: 'PENDING_VETO_REVIEW', version: 1 });

    await prisma.leagueBite.updateMany({
      where: { leagueId: ids.league },
      data: { status: 'CANCELLED' },
    });
    await expect(service.processDueLeagueTrades(due)).resolves.toBe(1);
    await expect(ownerOf(ids.secondPlayer)).resolves.toBe(ids.firstMember);
  });

  it('reaches a due trade behind held ones when the batch is full', async () => {
    await setReviewMode('VETO', 3);
    const held = await createTrade();
    await act(ids.secondUser, held.threadId, 'accept', held.version, 'accept-paging-held-0001');
    await grantBite(ids.secondMember);
    const other = await addTeam('paging');
    const commissionerPlayer = await addPlayer('paging-commissioner', ids.commissionerMember);
    const open = await service.createLeagueTrade(
      ids.league,
      other.userId,
      {
        recipientMemberId: ids.commissionerMember,
        sendingPlayerIds: [other.playerId],
        receivingPlayerIds: [commissionerPlayer],
        message: 'Behind the held trade',
        idempotencyKey: 'create-paging-open-0001',
      },
      now
    );

    await expect(
      service.processDueLeagueTrades(new Date(now.getTime() + 80 * 60 * 60 * 1000), 1)
    ).resolves.toBe(1);
    await expect(statusOf(open.threadId)).resolves.toBe('EXPIRED');
    await expect(statusOf(held.threadId)).resolves.toBe('PENDING_VETO_REVIEW');
  });

  it('vetoes a due trade whose vetoes meet the threshold once a voter has left', async () => {
    await setReviewMode('VETO', 3);
    const voter = await addTeam('voter');
    const leaver = await addTeam('leaver');
    const created = await createTrade();
    const accepted = await act(
      ids.secondUser,
      created.threadId,
      'accept',
      created.version,
      'accept-late-veto-0001'
    );
    const first = await act(
      ids.commissionerUser,
      created.threadId,
      'veto',
      accepted.version,
      'veto-late-0001'
    );
    const second = await act(
      voter.userId,
      created.threadId,
      'veto',
      first.version,
      'veto-late-0002'
    );
    expect(second).toMatchObject({ status: 'PENDING_VETO_REVIEW' });

    await deactivateMember(leaver.memberId);
    const settled: unknown[] = [];
    await expect(
      service.processDueLeagueTrades(new Date(now.getTime() + 25 * 60 * 60 * 1000), 50, {
        onSettled: async (trade) => {
          // The result is already saved when the emails are queued.
          settled.push({ ...trade, saved: await statusOf(trade.threadId) });
        },
      })
    ).resolves.toBe(1);
    expect(settled).toEqual([
      expect.objectContaining({
        leagueId: ids.league,
        threadId: created.threadId,
        status: 'VETOED',
        version: second.version + 1,
        saved: 'VETOED',
      }),
    ]);
    await expect(statusOf(created.threadId)).resolves.toBe('VETOED');
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.firstMember);
  });

  it('caps the veto threshold at the two teams outside the trade in a four-team league', async () => {
    await setReviewMode('VETO', 3);
    const voter = await addTeam('cap');
    const created = await createTrade();
    const accepted = await act(
      ids.secondUser,
      created.threadId,
      'accept',
      created.version,
      'accept-cap-four-0001'
    );
    const first = await act(
      ids.commissionerUser,
      created.threadId,
      'veto',
      accepted.version,
      'veto-cap-four-0001'
    );
    expect(first).toMatchObject({ status: 'PENDING_VETO_REVIEW' });
    const review = await readModel.loadAuthorizedLeagueTradeCentre({
      leagueId: ids.league,
      userId: voter.userId,
      view: 'review',
    });
    expect(review.trades[0]?.currentOffer.vetoThreshold).toBe(2);

    const second = await act(
      voter.userId,
      created.threadId,
      'veto',
      first.version,
      'veto-cap-four-0002'
    );
    expect(second).toMatchObject({ status: 'VETOED' });
  });

  it('lets only one of two simultaneous trades through a trade limit of one', async () => {
    await prisma.leagueSettings.update({ where: { id: ids.settings }, data: { tradeLimit: 1 } });
    const other = await addTeam('race');
    const spare = await addPlayer('race-first', ids.firstMember);
    const withSecond = await createTrade();
    const withOther = await service.createLeagueTrade(
      ids.league,
      ids.firstUser,
      {
        recipientMemberId: other.memberId,
        sendingPlayerIds: [spare],
        receivingPlayerIds: [other.playerId],
        message: 'Second offer',
        idempotencyKey: 'create-race-0002',
      },
      now
    );

    const results = await Promise.all([
      act(ids.secondUser, withSecond.threadId, 'accept', withSecond.version, 'accept-race-0001'),
      act(other.userId, withOther.threadId, 'accept', withOther.version, 'accept-race-0002'),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual(['COMPLETED', 'INVALIDATED']);
  });

  it('refuses a counter from a trade whose team has reached its trade limit', async () => {
    await prisma.leagueSettings.update({ where: { id: ids.settings }, data: { tradeLimit: 1 } });
    const other = await addTeam('counter-limit');
    const spare = await addPlayer('counter-limit-first', ids.firstMember);
    const withSecond = await createTrade();
    const withOther = await service.createLeagueTrade(
      ids.league,
      ids.firstUser,
      {
        recipientMemberId: other.memberId,
        sendingPlayerIds: [spare],
        receivingPlayerIds: [other.playerId],
        message: 'Second offer',
        idempotencyKey: 'create-counter-limit-02',
      },
      now
    );
    await expect(
      act(other.userId, withOther.threadId, 'accept', withOther.version, 'accept-counter-limit-1')
    ).resolves.toMatchObject({ status: 'COMPLETED' });

    await expect(
      service.executeLeagueTradeAction(
        ids.league,
        ids.secondUser,
        withSecond.threadId,
        {
          action: 'counter',
          expectedVersion: withSecond.version,
          idempotencyKey: 'counter-limit-00001',
          sendingPlayerIds: [ids.secondPlayer],
          receivingPlayerIds: [ids.firstPlayer],
        },
        now
      )
    ).rejects.toMatchObject({ code: 'TRADE_LIMIT_REACHED', status: 409 });
  });

  it('completes a commissioner trade at once when no other team can review it', async () => {
    await setReviewMode('ADMIN');
    await prisma.leagueRosterPlayer.update({
      where: { leagueId_playerId: { leagueId: ids.league, playerId: ids.firstPlayer } },
      data: { memberId: ids.commissionerMember },
    });
    await deactivateMember(ids.firstMember);
    const created = await service.createLeagueTrade(
      ids.league,
      ids.commissionerUser,
      createInput({ idempotencyKey: 'create-no-voters-0001' }),
      now
    );

    const accepted = await act(
      ids.secondUser,
      created.threadId,
      'accept',
      created.version,
      'accept-no-voters-0001'
    );

    expect(accepted).toMatchObject({ status: 'COMPLETED' });
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.secondMember);
  });

  it('moves an accepted ADMIN trade to a veto vote when a party becomes its only commissioner', async () => {
    await setReviewMode('ADMIN');
    const created = await createTrade();
    const accepted = await act(
      ids.secondUser,
      created.threadId,
      'accept',
      created.version,
      'accept-stranded-0001'
    );
    expect(accepted).toMatchObject({ status: 'PENDING_ADMIN_REVIEW' });
    await prisma.league.update({ where: { id: ids.league }, data: { ownerId: ids.firstUser } });

    await expect(
      act(ids.firstUser, created.threadId, 'approve', accepted.version, 'approve-stranded-0001')
    ).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });

    const sweptAt = new Date(now.getTime() + 60 * 60 * 1000);
    await expect(service.processDueLeagueTrades(sweptAt)).resolves.toBe(1);
    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: created.threadId } })
    ).resolves.toMatchObject({
      status: 'PENDING_VETO_REVIEW',
      reviewEndsAt: new Date(sweptAt.getTime() + 24 * 60 * 60 * 1000),
    });
    await expect(
      prisma.leagueTradeOffer.findUniqueOrThrow({ where: { id: created.offerId } })
    ).resolves.toMatchObject({ reviewMode: 'VETO' });
  });

  it('marks a trade as held and hides accept while a bite is waiting', async () => {
    await createTrade();
    await grantBite(ids.firstMember);

    const inbox = await readModel.loadAuthorizedLeagueTradeCentre({
      leagueId: ids.league,
      userId: ids.secondUser,
      view: 'inbox',
    });

    expect(inbox.trades[0]).toMatchObject({
      heldReason: 'BITE_PENDING',
      allowedActions: ['decline', 'counter'],
    });
  });

  it('reports the league review rule to every viewer and flags commissioner teams', async () => {
    await setReviewMode('ADMIN');

    const centre = await readModel.loadAuthorizedLeagueTradeCentre({
      leagueId: ids.league,
      userId: ids.commissionerUser,
      view: 'inbox',
    });

    expect(centre.rules.reviewMode).toBe('admin');
    expect(
      Object.fromEntries(centre.teams.map((team) => [team.memberId, team.isCommissioner]))
    ).toMatchObject({ [ids.firstMember]: false, [ids.secondMember]: false });
  });

  it('approves an ADMIN trade the commissioner has not reviewed when its review hours end', async () => {
    await setReviewMode('ADMIN');
    const created = await createTrade();
    const accepted = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-admin-window-0001',
      },
      now
    );
    expect(accepted).toMatchObject({ status: 'PENDING_ADMIN_REVIEW' });

    await expect(
      service.processDueLeagueTrades(new Date(now.getTime() + 25 * 60 * 60 * 1000))
    ).resolves.toBe(1);
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.secondMember);
    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: created.threadId } })
    ).resolves.toMatchObject({ status: 'COMPLETED' });
  });

  it('refuses commissioner approval after the trade deadline', async () => {
    await setReviewMode('ADMIN');
    const created = await createTrade();
    const accepted = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-admin-deadline-0001',
      },
      now
    );
    await prisma.leagueSettings.update({
      where: { id: ids.settings },
      data: { tradeDeadline: new Date(now.getTime() + 60_000) },
    });

    await expect(
      service.executeLeagueTradeAction(
        ids.league,
        ids.commissionerUser,
        created.threadId,
        {
          action: 'approve',
          expectedVersion: accepted.version,
          idempotencyKey: 'approve-admin-deadline-0001',
        },
        new Date(now.getTime() + 120_000)
      )
    ).rejects.toMatchObject({ code: 'TRADE_DEADLINE_PASSED' });
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.firstMember);
  });

  it('completes a VETO trade when its review window expires without enough vetoes', async () => {
    await setReviewMode('VETO', 3);
    const created = await createTrade();
    const accepted = await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-veto-window-0001',
      },
      now
    );

    expect(accepted).toMatchObject({ status: 'PENDING_VETO_REVIEW', version: 1 });
    await expect(
      service.processDueLeagueTrades(new Date(now.getTime() + 25 * 60 * 60 * 1000))
    ).resolves.toBe(1);
    await expect(ownerOf(ids.firstPlayer)).resolves.toBe(ids.secondMember);
    await expect(ownerOf(ids.secondPlayer)).resolves.toBe(ids.firstMember);
    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: created.threadId } })
    ).resolves.toMatchObject({ status: 'COMPLETED', version: 2 });
  });

  it('invalidates a due VETO trade when a participant leaves during review', async () => {
    await setReviewMode('VETO', 3);
    const created = await createTrade();
    await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-veto-inactive-0001',
      },
      now
    );
    await deactivateMember(ids.firstMember);

    await expect(
      service.processDueLeagueTrades(new Date(now.getTime() + 25 * 60 * 60 * 1000))
    ).resolves.toBe(1);
    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: created.threadId } })
    ).resolves.toMatchObject({ status: 'INVALIDATED', version: 2 });
    await expect(
      prisma.leagueTradeEvent.findFirstOrThrow({
        where: { threadId: created.threadId, eventType: 'INVALIDATED' },
      })
    ).resolves.toMatchObject({ reasonCode: 'PARTICIPANT_INACTIVE' });
  });

  it('terminally invalidates a due trade from a season that is no longer active', async () => {
    await setReviewMode('VETO', 3);
    const created = await createTrade();
    await service.executeLeagueTradeAction(
      ids.league,
      ids.secondUser,
      created.threadId,
      {
        action: 'accept',
        expectedVersion: created.version,
        idempotencyKey: 'accept-veto-rollover-0001',
      },
      now
    );
    await prisma.league.update({
      where: { id: ids.league },
      data: { activeSeasonId: null },
    });

    const dueAt = new Date(now.getTime() + 25 * 60 * 60 * 1000);
    await expect(service.processDueLeagueTrades(dueAt)).resolves.toBe(1);
    await expect(service.processDueLeagueTrades(dueAt)).resolves.toBe(0);
    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: created.threadId } })
    ).resolves.toMatchObject({ status: 'INVALIDATED', version: 2 });
    await expect(
      prisma.leagueTradeEvent.findFirstOrThrow({
        where: { threadId: created.threadId, eventType: 'INVALIDATED' },
      })
    ).resolves.toMatchObject({ reasonCode: 'SEASON_CLOSED' });
  });
});

async function seedLeague(): Promise<void> {
  await prisma.leagueSettings.create({
    data: {
      id: ids.settings,
      rosterSize: 4,
      benchSize: 2,
      maxTeams: 8,
      pickSeconds: 60,
      draftType: 'SNAKE',
      startAt: now,
      tradeLimit: 10,
      tradeReviewMode: 'NONE',
      tradeOfferExpiryHours: 72,
      tradeReviewHours: 24,
      tradeVetoThreshold: 3,
    },
  });
  await prisma.user.createMany({
    data: [
      user(ids.commissionerUser, 'commissioner'),
      user(ids.firstUser, 'first-manager'),
      user(ids.secondUser, 'second-manager'),
    ],
  });
  await prisma.league.create({
    data: {
      id: ids.league,
      name: 'Trade service test league',
      inviteCode: 'TRADETEST',
      ownerId: ids.commissionerUser,
      settingsId: ids.settings,
    },
  });
  await prisma.leagueSeason.create({
    data: { id: ids.season, leagueId: ids.league, label: '2026', year: 2026 },
  });
  await prisma.draft.create({
    data: {
      id: ids.draft,
      leagueId: ids.league,
      seasonId: ids.season,
      status: 'COMPLETED',
      totalPicks: 8,
    },
  });
  await prisma.league.update({
    where: { id: ids.league },
    data: { activeSeasonId: ids.season },
  });
  await prisma.leagueMember.createMany({
    data: [
      member(ids.commissionerMember, ids.commissionerUser, 'Commissioner', 'OWNER'),
      member(ids.firstMember, ids.firstUser, 'First Team', 'MANAGER'),
      member(ids.secondMember, ids.secondUser, 'Second Team', 'MANAGER'),
    ],
  });
  await prisma.player.createMany({
    data: [
      { id: ids.firstPlayer, name: 'First Player', club: 'AAA', position: 'MID' },
      { id: ids.secondPlayer, name: 'Second Player', club: 'BBB', position: 'FWD' },
    ],
  });
  await prisma.playerExternalIdentity.create({
    data: {
      provider: 'statly-legacy',
      externalId: ids.firstPlayerAlias,
      playerId: ids.firstPlayer,
    },
  });
  await prisma.leagueRosterPlayer.createMany({
    data: [
      {
        id: 'trade-test-roster-player-first',
        leagueId: ids.league,
        memberId: ids.firstMember,
        playerId: ids.firstPlayer,
      },
      {
        id: 'trade-test-roster-player-second',
        leagueId: ids.league,
        memberId: ids.secondMember,
        playerId: ids.secondPlayer,
      },
    ],
  });
}

async function deleteFixtures(): Promise<void> {
  await deleteLeagueFixtures(prisma, {
    leagueIds: [ids.league],
    playerIds: [ids.firstPlayer, ids.firstPlayerAlias, ids.secondPlayer],
    settingsIds: [ids.settings],
    userIds: [ids.commissionerUser, ids.firstUser, ids.secondUser],
  });
}

async function grantBite(victimMemberId: string): Promise<void> {
  await prisma.leagueBite.create({
    data: {
      leagueId: ids.league,
      seasonId: ids.season,
      roundId: 'trade-test-round-1',
      round: 1,
      matchupId: `trade-test-matchup-${victimMemberId}`,
      bloodsuckerMemberId: ids.commissionerMember,
      victimMemberId,
      grantedWinnerMemberId: ids.commissionerMember,
      opensAt: now,
      deadlineAt: new Date(now.getTime() + 48 * 60 * 60 * 1000),
    },
  });
}

const everyUser = { userId: { startsWith: 'trade-test-' } };

async function addPhones(...userIds: string[]): Promise<void> {
  await prisma.pushDevice.createMany({
    data: userIds.map((userId) => ({
      userId,
      token: `ExponentPushToken[${userId}]`,
      platform: 'IOS' as const,
    })),
  });
}

async function dropFirstPlayer(): Promise<void> {
  const { dropRosterPlayerInTransaction } = await import('@/server/rosters/rosterDrop');
  await prisma.$transaction((tx) =>
    dropRosterPlayerInTransaction(tx, {
      leagueId: ids.league,
      memberId: ids.firstMember,
      playerId: ids.firstPlayer,
      earlierRounds: [],
      now,
    })
  );
}

/** What is waiting to be sent: how, to whom, under which key, and its state. */
async function queuedMessages(): Promise<string[][]> {
  const rows = await prisma.notificationDelivery.findMany({ where: everyUser });
  return rows
    .map(({ channel, userId, eventKey, status }) => [channel, userId, eventKey, status])
    .sort((a, b) => a.join().localeCompare(b.join()));
}

async function resetTradeState(): Promise<void> {
  await prisma.notificationDelivery.deleteMany({ where: everyUser });
  await prisma.pushDevice.deleteMany({ where: everyUser });
  await prisma.leagueBite.deleteMany({ where: { leagueId: ids.league } });
  await prisma.leagueTradeCommand.deleteMany({ where: { leagueId: ids.league } });
  await prisma.leagueTradeThread.deleteMany({ where: { leagueId: ids.league } });
  await prisma.socialMessage.deleteMany({ where: { leagueId: ids.league } });
  await deleteExtras();
  await prisma.player.update({
    where: { id: ids.firstPlayer },
    data: { name: 'First Player', club: 'AAA', position: 'MID' },
  });
  await prisma.league.update({
    where: { id: ids.league },
    data: { activeSeasonId: ids.season, ownerId: ids.commissionerUser },
  });
  await prisma.leagueMember.updateMany({
    where: { leagueId: ids.league },
    data: { isActive: true, status: 'ACTIVE', notificationSettingsJson: Prisma.DbNull },
  });
  await prisma.leagueSettings.update({
    where: { id: ids.settings },
    data: {
      rosterSize: 4,
      tradeLimit: 10,
      tradeDeadline: null,
      tradeOfferExpiryHours: 72,
      tradeReviewHours: 24,
      tradeVetoThreshold: 3,
    },
  });
  // Upserted: a test may drop him.
  await prisma.leagueRosterPlayer.upsert({
    where: { leagueId_playerId: { leagueId: ids.league, playerId: ids.firstPlayer } },
    update: { memberId: ids.firstMember, acquiredBy: 'DRAFT' },
    create: {
      id: 'trade-test-roster-player-first',
      leagueId: ids.league,
      memberId: ids.firstMember,
      playerId: ids.firstPlayer,
      acquiredBy: 'DRAFT',
    },
  });
  await prisma.teamAction.deleteMany({
    where: { leagueId: ids.league, actionType: 'DROP_PLAYER' },
  });
  await prisma.leagueRosterPlayer.update({
    where: { leagueId_playerId: { leagueId: ids.league, playerId: ids.secondPlayer } },
    data: { memberId: ids.secondMember, acquiredBy: 'DRAFT' },
  });
  await setReviewMode('NONE');
  await setDraftStatus('COMPLETED');
}

const EXTRA = 'trade-test-extra-';

/** A further active team for one test, with one rostered player. Removed by `resetTradeState`. */
async function addTeam(
  key: string
): Promise<{ userId: string; memberId: string; playerId: string }> {
  const userId = `${EXTRA}user-${key}`;
  const memberId = `${EXTRA}member-${key}`;
  await prisma.user.create({ data: user(userId, `extra-${key}`) });
  await prisma.leagueMember.create({ data: member(memberId, userId, `Extra ${key}`, 'MANAGER') });
  return { userId, memberId, playerId: await addPlayer(key, memberId) };
}

async function addPlayer(key: string, memberId: string): Promise<string> {
  const playerId = `${EXTRA}player-${key}`;
  await prisma.player.create({
    data: { id: playerId, name: `Extra ${key}`, club: 'CCC', position: 'DEF' },
  });
  await prisma.leagueRosterPlayer.create({ data: { leagueId: ids.league, memberId, playerId } });
  return playerId;
}

async function deleteExtras(): Promise<void> {
  await prisma.leagueRosterPlayer.deleteMany({ where: { playerId: { startsWith: EXTRA } } });
  await prisma.leagueMember.deleteMany({ where: { id: { startsWith: EXTRA } } });
  await prisma.player.deleteMany({ where: { id: { startsWith: EXTRA } } });
  await prisma.user.deleteMany({ where: { id: { startsWith: EXTRA } } });
}

async function act(
  userId: string,
  threadId: string,
  action: 'accept' | 'approve' | 'veto',
  expectedVersion: number,
  idempotencyKey: string
): Promise<Awaited<ReturnType<TradeServiceModule['executeLeagueTradeAction']>>> {
  return service.executeLeagueTradeAction(
    ids.league,
    userId,
    threadId,
    { action, expectedVersion, idempotencyKey },
    now
  );
}

/** A coach's league bell, newest first: what each notice says, where it opens and if it is read. */
async function bellOf(userId: string): Promise<Array<[string, string, 'read' | 'unread']>> {
  const { listLeagueNotifications } = await import('@/server/leagues/social/socialNotifications');
  const { items } = await listLeagueNotifications(ids.league, userId);
  return items.map((item) => [item.title, item.href, item.read ? 'read' : 'unread']);
}

async function statusOf(threadId: string): Promise<string> {
  return (await prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: threadId } })).status;
}

async function setDraftStatus(status: 'LIVE' | 'PAUSED' | 'COMPLETED'): Promise<void> {
  await prisma.draft.update({ where: { id: ids.draft }, data: { status } });
}

async function createTrade(
  overrides: Record<string, unknown> = {}
): Promise<Awaited<ReturnType<TradeServiceModule['createLeagueTrade']>>> {
  return service.createLeagueTrade(ids.league, ids.firstUser, createInput(overrides), now);
}

function createInput(overrides: Record<string, unknown> = {}) {
  return {
    recipientMemberId: ids.secondMember,
    sendingPlayerIds: [ids.firstPlayer],
    receivingPlayerIds: [ids.secondPlayer],
    message: 'Opening offer',
    idempotencyKey: 'create-trade-0001',
    ...overrides,
  };
}

async function setReviewMode(mode: TradeReviewMode, vetoThreshold = 3): Promise<void> {
  await prisma.leagueSettings.update({
    where: { id: ids.settings },
    data: { tradeReviewMode: mode, tradeVetoThreshold: vetoThreshold },
  });
}

async function deactivateMember(memberId: string): Promise<void> {
  await prisma.leagueMember.update({
    where: { id: memberId },
    data: { isActive: false, status: 'INACTIVE' },
  });
}

async function ownerOf(playerId: string): Promise<string | undefined> {
  return (
    await prisma.leagueRosterPlayer.findUnique({
      where: { leagueId_playerId: { leagueId: ids.league, playerId } },
      select: { memberId: true },
    })
  )?.memberId;
}

function user(id: string, name: string) {
  return {
    id,
    email: `${name}@trade-test.invalid`,
    passwordHash: 'not-used-in-tests',
    displayName: name,
  };
}

function member(id: string, userId: string, teamName: string, role: 'OWNER' | 'MANAGER') {
  return { id, leagueId: ids.league, userId, teamName, role };
}
