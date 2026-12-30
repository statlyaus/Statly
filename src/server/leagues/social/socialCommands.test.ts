import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const tx = {
    socialCommand: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    socialMessage: {
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    socialConversation: {
      createMany: vi.fn(),
      findUniqueOrThrow: vi.fn(),
    },
    socialOutboxEvent: {
      findFirst: vi.fn(),
      create: vi.fn(),
    },
    socialPost: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    socialReply: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    socialModerationRecord: {
      create: vi.fn(),
    },
    socialReport: {
      updateMany: vi.fn().mockResolvedValue({ count: 0 }),
    },
    socialReadState: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
    leagueMember: {
      findFirst: vi.fn(),
      findMany: vi.fn(),
    },
    socialMute: {
      create: vi.fn(),
      updateMany: vi.fn(),
    },
    socialBlock: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    leagueNotification: {
      deleteMany: vi.fn(),
      createMany: vi.fn(),
    },
    pushDevice: {
      findMany: vi.fn().mockResolvedValue([]),
    },
  };
  return {
    requireLeagueSocialAccess: vi.fn(),
    loadMentionNames: vi.fn(),
    transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
    tx,
  };
});

vi.mock('@/lib/prisma', () => ({
  prisma: {
    $transaction: mocks.transaction,
  },
}));

vi.mock('./socialAccess', () => ({
  requireLeagueSocialAccess: mocks.requireLeagueSocialAccess,
  requireSocialPublishingAccess: vi.fn(),
  requireSocialManager: vi.fn(),
}));

vi.mock('./socialDto', () => ({
  loadMentionNames: mocks.loadMentionNames,
  socialMessageInclude: {},
  socialPostInclude: {},
  socialReplyInclude: {},
  toSocialMessage: vi.fn((record) => ({
    id: record.id,
    leagueId: record.leagueId,
    seasonId: record.seasonId,
    type: 'member',
    content: record.content,
    context: record.contextJson ?? undefined,
    gif: record.giphyId ? { provider: 'giphy', id: record.giphyId } : undefined,
    author: null,
    createdAt: record.createdAt.toISOString(),
    moderationStatus: 'active',
    isOwn: true,
  })),
  toSocialPost: vi.fn((record) => record),
  toSocialReply: vi.fn((record) => record),
}));

import {
  createSocialMessage,
  deleteSocialMessage,
  deleteSocialPost,
  deleteSocialReply,
  editSocialPost,
  editSocialReply,
  markSocialChannelRead,
  moderateSocialContent,
} from './socialCommands';

describe('league social Activity commands', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireLeagueSocialAccess.mockResolvedValue({
      leagueId: 'league-1',
      seasonId: 'season-1',
      userId: 'user-1',
      memberId: 'member-1',
      canManage: false,
      canPublish: true,
      standardsAccepted: true,
      mutedUntil: null,
    });
    mocks.tx.socialCommand.findUnique.mockResolvedValue(null);
    mocks.tx.socialCommand.create.mockResolvedValue({ id: 'command-1' });
    mocks.tx.socialCommand.update.mockResolvedValue({});
    mocks.tx.socialMessage.create.mockImplementation(({ data }) =>
      Promise.resolve({
        id: 'message-1',
        ...data,
        createdAt: new Date('2026-07-19T10:00:00.000Z'),
      })
    );
    mocks.tx.socialOutboxEvent.create.mockResolvedValue({ sequence: 22 });
    mocks.tx.socialConversation.createMany.mockResolvedValue({ count: 0 });
    mocks.tx.socialConversation.findUniqueOrThrow.mockResolvedValue({ id: 'conversation-1' });
    mocks.tx.socialReadState.findUnique.mockResolvedValue(null);
    mocks.tx.socialReadState.upsert.mockResolvedValue({});
    mocks.loadMentionNames.mockResolvedValue(new Map());
  });

  it('tells the active members a league chat message mentions, in its transaction', async () => {
    mocks.loadMentionNames.mockResolvedValue(new Map([['member-2', 'Hawks']]));
    mocks.tx.leagueMember.findMany.mockResolvedValue([
      { id: 'member-2', isActive: true, status: 'ACTIVE', notificationSettingsJson: null },
    ]);

    await createSocialMessage('league-1', 'user-1', {
      content: 'Over to you <@member-2> and <@gone>',
      idempotencyKey: 'message:mention-1',
    });

    expect(mocks.loadMentionNames).toHaveBeenCalledWith(mocks.tx, 'league-1', [
      'Over to you <@member-2> and <@gone>',
    ]);
    // Only the member who resolved is asked about; the unknown id is plain text.
    expect(mocks.tx.leagueMember.findMany.mock.calls[0][0].where.id).toEqual({
      in: ['member-2'],
    });
    expect(mocks.tx.leagueNotification.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ kind: 'MENTION', messageId: 'message-1' })],
      skipDuplicates: true,
    });
  });

  it("removes a message's mention notices when its author deletes it", async () => {
    const existing = {
      id: 'message-1',
      leagueId: 'league-1',
      seasonId: 'season-1',
      authorUserId: 'user-1',
      authorMemberId: 'member-1',
      conversationId: null,
      content: 'Hi <@member-2>',
      giphyId: null,
      deletedAt: null,
      createdAt: new Date('2026-07-19T10:00:00.000Z'),
    };
    mocks.tx.socialMessage.findFirst.mockResolvedValue(existing);
    mocks.tx.socialMessage.update.mockImplementation(async ({ data }) => ({
      ...existing,
      ...data,
    }));

    await deleteSocialMessage('league-1', 'user-1', 'message-1');

    expect(mocks.tx.leagueNotification.deleteMany).toHaveBeenCalledWith({
      where: { messageId: 'message-1' },
    });
  });

  it('removes a post without changing its lock, so restoring it leaves the lock as it was', async () => {
    mocks.requireLeagueSocialAccess.mockResolvedValue({
      leagueId: 'league-1',
      seasonId: 'season-1',
      userId: 'user-1',
      memberId: 'member-1',
      canManage: true,
    });
    mocks.tx.socialPost.findFirst.mockResolvedValue({
      id: 'post-1',
      authorUserId: 'user-2',
      authorMemberId: 'member-2',
      deletedAt: null,
      title: 'Title',
      body: 'Body',
    });
    mocks.tx.socialPost.update.mockImplementation(async ({ data }) => ({
      id: 'post-1',
      leagueId: 'league-1',
      seasonId: 'season-1',
      ...data,
    }));

    await deleteSocialPost('league-1', 'user-1', 'post-1');

    const data = mocks.tx.socialPost.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ moderationStatus: 'REMOVED' });
    expect(data).not.toHaveProperty('isLocked');
    expect(data).not.toHaveProperty('lockedAt');
    expect(mocks.tx.leagueNotification.deleteMany).toHaveBeenCalledWith({
      where: { OR: [{ postId: 'post-1' }, { reply: { postId: 'post-1' } }] },
    });
  });

  it('refuses to edit or delete a post or reply for anyone but its author', async () => {
    const theirs = { authorUserId: 'user-2', authorMemberId: 'member-2', deletedAt: null };
    mocks.tx.socialPost.findFirst.mockResolvedValue({ id: 'post-1', ...theirs });
    mocks.tx.socialReply.findFirst.mockResolvedValue({ id: 'reply-1', ...theirs });
    mocks.tx.socialPost.update.mockClear();

    for (const attempt of [
      editSocialPost('league-1', 'user-1', 'post-1', { title: 'Mine', body: 'Now' }),
      deleteSocialPost('league-1', 'user-1', 'post-1'),
      editSocialReply('league-1', 'user-1', 'reply-1', { body: 'Now' }),
      deleteSocialReply('league-1', 'user-1', 'reply-1'),
    ]) {
      await expect(attempt).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
    expect(mocks.tx.socialPost.update).not.toHaveBeenCalled();
    expect(mocks.tx.socialReply.update).not.toHaveBeenCalled();
  });

  it('persists validated discussion context with an idempotent member message', async () => {
    const context = {
      type: 'trade' as const,
      id: 'trade-1',
      title: 'Trade proposal',
      subtitle: 'Two-player swap',
      metadata: { status: 'Pending' },
    };

    await createSocialMessage('league-1', 'user-1', {
      content: 'Would you accept this?',
      context,
      idempotencyKey: 'message:context-1',
    });

    expect(mocks.tx.socialMessage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        leagueId: 'league-1',
        seasonId: 'season-1',
        authorUserId: 'user-1',
        contextJson: context,
      }),
      include: {},
    });
  });

  it('persists a GIF-only message and includes its identity in the realtime outbox', async () => {
    await createSocialMessage('league-1', 'user-1', {
      content: '',
      gif: { provider: 'giphy', id: 'xT9IgG50Fb7Mi0prBC' },
      idempotencyKey: 'message:giphy-1',
    });

    expect(mocks.tx.socialMessage.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        content: '',
        giphyId: 'xT9IgG50Fb7Mi0prBC',
        conversationId: 'conversation-1',
      }),
      include: {},
    });
    expect(mocks.tx.socialOutboxEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        channel: 'CHAT',
        conversationId: 'conversation-1',
        eventType: 'social:message',
        payloadJson: expect.objectContaining({
          gif: { provider: 'giphy', id: 'xT9IgG50Fb7Mi0prBC' },
        }),
      }),
    });
  });

  it('stores Activity read state and publishes its cross-device cursor on Activity', async () => {
    mocks.tx.socialOutboxEvent.findFirst.mockResolvedValueOnce({ sequence: 22 });

    await expect(
      markSocialChannelRead('league-1', 'user-1', {
        channel: 'activity',
        sequence: 22,
      })
    ).resolves.toEqual({ channel: 'activity', sequence: 22 });

    expect(mocks.tx.socialOutboxEvent.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          sequence: 22,
          channel: 'ACTIVITY',
        }),
      })
    );
    expect(mocks.tx.socialReadState.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ channel: 'ACTIVITY', lastReadSequence: 22 }),
      })
    );
    expect(mocks.tx.socialOutboxEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        channel: 'ACTIVITY',
        eventType: 'social:read-state',
        payloadJson: expect.objectContaining({ channel: 'activity' }),
      }),
    });
  });

  it('commits a mute with a league event that names nobody, so open screens reload', async () => {
    mocks.tx.leagueMember.findFirst.mockResolvedValue({ id: 'member-2' });
    mocks.tx.socialMute.create.mockResolvedValue({
      id: 'mute-1',
      expiresAt: new Date('2099-01-01T00:00:00.000Z'),
    });

    await expect(
      moderateSocialContent('league-1', 'user-1', {
        action: 'mute',
        userId: 'user-2',
        until: '2099-01-01T00:00:00.000Z',
        reason: 'Abuse',
      })
    ).resolves.toMatchObject({ action: 'mute', userId: 'user-2', muteId: 'mute-1' });

    const event = mocks.tx.socialOutboxEvent.create.mock.calls[0][0].data;
    expect(event).toMatchObject({
      leagueId: 'league-1',
      seasonId: 'season-1',
      channel: 'CHAT',
      eventType: 'social:moderation',
      aggregateType: 'mute',
      aggregateId: 'mute-1',
    });
    expect(JSON.stringify(event.payloadJson)).not.toContain('user-2');
  });

  it('publishes an unmute and refuses to mute someone who is not an active member', async () => {
    mocks.tx.leagueMember.findFirst.mockResolvedValue({ id: 'member-2' });
    mocks.tx.socialMute.updateMany.mockResolvedValue({ count: 1 });

    await moderateSocialContent('league-1', 'user-1', {
      action: 'unmute',
      userId: 'user-2',
      reason: 'Served',
    });
    expect(mocks.tx.socialOutboxEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        eventType: 'social:moderation',
        payloadJson: expect.objectContaining({ action: 'unmute' }),
      }),
    });

    mocks.tx.socialOutboxEvent.create.mockClear();
    mocks.tx.leagueMember.findFirst.mockResolvedValue(null);
    await expect(
      moderateSocialContent('league-1', 'user-1', {
        action: 'mute',
        userId: 'user-9',
        until: '2099-01-01T00:00:00.000Z',
        reason: 'Abuse',
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(mocks.tx.socialOutboxEvent.create).not.toHaveBeenCalled();
  });
});
