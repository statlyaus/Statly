import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  LeagueSocialSummary,
  SocialMessage,
  SocialPost,
  SocialRealtimeEnvelope,
} from '@/types/social';

import { useLeagueSocial } from './useLeagueSocial';

const mocks = vi.hoisted(() => {
  const handlers = new Map<string, (value?: unknown) => void>();
  return {
    handlers,
    socket: {
      connected: false,
      emit: vi.fn(),
      on: vi.fn((event: string, handler: (value?: unknown) => void) => {
        handlers.set(event, handler);
      }),
      off: vi.fn((event: string) => {
        handlers.delete(event);
      }),
    },
    authenticatedFetch: vi.fn(),
  };
});

vi.mock('@/contexts/SocketContext', () => ({
  useSocket: () => mocks.socket,
}));

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: mocks.authenticatedFetch,
}));

const summary: LeagueSocialSummary = {
  leagueId: 'league-1',
  seasonId: 'season-1',
  canManage: false,
  canPublish: true,
  standardsAccepted: true,
  mutedUntil: null,
  leagueConversationId: 'league-chat',
  unread: { chat: 1, conversations: 0, board: 0, activity: 0 },
  latestSequence: { chat: 10, board: 0, activity: 0 },
  preferences: {
    chatInApp: true,
    boardPosts: false,
    ownPostReplies: true,
    announcements: true,
    tradeDiscussions: false,
    mentions: true,
    systemActivityInApp: true,
  },
  categories: [],
  memberId: 'member-1',
  mentionableMembers: [],
};

const memberMessage: SocialMessage = {
  id: 'message-1',
  leagueId: 'league-1',
  seasonId: 'season-1',
  type: 'member',
  content: 'Member message',
  author: {
    userId: 'user-2',
    displayName: 'Other Member',
    teamName: 'Other Team',
  },
  createdAt: '2026-07-19T10:00:00.000Z',
  moderationStatus: 'active',
  isOwn: false,
};

const systemActivity: SocialMessage = {
  ...memberMessage,
  id: 'activity-1',
  type: 'system',
  content: 'Player drafted',
  author: null,
};

function response<T>(data: T): Response {
  return {
    ok: true,
    status: 200,
    json: vi.fn().mockResolvedValue({ success: true, data }),
  } as unknown as Response;
}

function initialResponse(url: string): Response {
  if (url.endsWith('/summary')) return response(summary);
  if (url.includes('/messages?')) {
    return response({ items: [memberMessage, systemActivity], nextCursor: null });
  }
  if (url.includes('/activity?')) {
    return response({ items: [systemActivity, memberMessage], nextCursor: 'activity-cursor' });
  }
  if (url.includes('/posts?')) return response({ items: [], nextCursor: null });
  throw new Error(`Unexpected request: ${url}`);
}

function envelope(
  event: SocialRealtimeEnvelope['event'],
  channel: SocialRealtimeEnvelope['channel'],
  sequence: number,
  payload: SocialRealtimeEnvelope['payload'],
  conversationId?: string | null
): SocialRealtimeEnvelope {
  return {
    id: `event-${sequence}`,
    sequence,
    leagueId: 'league-1',
    seasonId: 'season-1',
    ...(conversationId === undefined ? {} : { conversationId }),
    channel,
    event,
    payload,
    occurredAt: '2026-07-19T10:01:00.000Z',
  };
}

describe('useLeagueSocial', () => {
  beforeEach(() => {
    mocks.handlers.clear();
    mocks.socket.connected = true;
    mocks.socket.emit.mockReset();
    mocks.socket.emit.mockImplementation(
      (event: string, _payload: unknown, acknowledge?: (result: { ok: boolean }) => void) => {
        if (event === 'social:join') acknowledge?.({ ok: true });
      }
    );
    mocks.socket.on.mockClear();
    mocks.socket.off.mockClear();
    mocks.authenticatedFetch.mockReset();
    mocks.authenticatedFetch.mockImplementation((url: string) =>
      Promise.resolve(initialResponse(url))
    );
  });

  it('keeps member chat and system activity separate while receiving both in realtime', async () => {
    const { result, unmount } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.messages.map((item) => item.id)).toEqual(['message-1']);
    expect(result.current.activity.map((item) => item.id)).toEqual(['activity-1']);
    expect(result.current.activityCursor).toBe('activity-cursor');
    expect(mocks.socket.emit).toHaveBeenCalledWith(
      'social:join',
      { leagueId: 'league-1' },
      expect.any(Function)
    );

    act(() => {
      mocks.handlers.get('social:message')?.(
        envelope('social:message', 'chat', 11, { ...memberMessage, id: 'message-2' })
      );
      mocks.handlers.get('social:activity')?.(
        envelope('social:activity', 'activity', 12, {
          ...systemActivity,
          id: 'activity-2',
        })
      );
    });

    expect(result.current.messages.map((item) => item.id)).toEqual(['message-1', 'message-2']);
    expect(result.current.activity.map((item) => item.id)).toEqual(['activity-1', 'activity-2']);
    expect(result.current.summary?.unread).toEqual({
      chat: 2,
      conversations: 0,
      board: 0,
      activity: 1,
    });

    unmount();
    expect(mocks.socket.emit).toHaveBeenCalledWith('social:leave', { leagueId: 'league-1' });
  });

  it('posts and reconciles a structured GIF-only chat message', async () => {
    const sentMessage: SocialMessage = {
      ...memberMessage,
      id: 'message-giphy',
      content: '',
      gif: { provider: 'giphy', id: 'xT9IgG50Fb7Mi0prBC' },
      author: { ...memberMessage.author!, userId: 'user-1' },
      isOwn: true,
    };
    mocks.authenticatedFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/messages') && init?.method === 'POST') {
        return Promise.resolve(response(sentMessage));
      }
      return Promise.resolve(initialResponse(url));
    });

    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.sendMessage({
        content: '',
        gif: { provider: 'giphy', id: 'xT9IgG50Fb7Mi0prBC' },
        idempotencyKey: 'chat:stable-attempt',
      });
    });

    const sendRequest = mocks.authenticatedFetch.mock.calls.find(
      ([url, init]) => String(url).endsWith('/messages') && init?.method === 'POST'
    );
    expect(sendRequest).toBeDefined();
    expect(JSON.parse(String(sendRequest?.[1]?.body))).toEqual({
      content: '',
      gif: { provider: 'giphy', id: 'xT9IgG50Fb7Mi0prBC' },
      idempotencyKey: 'chat:stable-attempt',
    });
    expect(result.current.messages.at(-1)).toEqual(sentMessage);
  });

  it('retries the same logical message with one idempotency key and reconciles one result', async () => {
    const sentMessage: SocialMessage = {
      ...memberMessage,
      id: 'message-retry',
      content: 'Retry this once',
      author: { ...memberMessage.author!, userId: 'user-1' },
      isOwn: true,
    };
    let sendAttempts = 0;
    mocks.authenticatedFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/messages') && init?.method === 'POST') {
        sendAttempts += 1;
        if (sendAttempts === 1) {
          return Promise.resolve({
            ok: false,
            status: 503,
            json: vi.fn().mockResolvedValue({
              success: false,
              error: 'Connection interrupted',
            }),
          } as unknown as Response);
        }
        return Promise.resolve(response(sentMessage));
      }
      return Promise.resolve(initialResponse(url));
    });

    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    const input = {
      content: 'Retry this once',
      idempotencyKey: 'chat:one-logical-attempt',
    };

    await act(async () => {
      await expect(result.current.sendMessage(input)).rejects.toThrow('Connection interrupted');
    });
    expect(result.current.submitError).toBe('Connection interrupted');

    act(() => result.current.clearSubmitError());
    expect(result.current.submitError).toBeNull();

    await act(async () => {
      await result.current.sendMessage(input);
    });

    const sendBodies = mocks.authenticatedFetch.mock.calls
      .filter(([url, init]) => String(url).endsWith('/messages') && init?.method === 'POST')
      .map(([, init]) => JSON.parse(String(init?.body)));
    expect(sendBodies).toEqual([input, input]);
    expect(result.current.messages.filter((message) => message.id === sentMessage.id)).toHaveLength(
      1
    );
  });

  it('retries a failed post with the same idempotency key until the draft changes or is posted', async () => {
    let failing = true;
    mocks.authenticatedFetch.mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/posts') && init?.method === 'POST') {
        return failing
          ? Promise.reject(new Error('Connection interrupted'))
          : Promise.resolve(response({ id: 'post-1' }));
      }
      return Promise.resolve(initialResponse(url));
    });
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    const draft = { categoryId: 'category-1', title: 'Trade deadline', body: 'It is Friday.' };
    const edited = { ...draft, body: 'It is Saturday.' };

    await act(async () => {
      await expect(result.current.createPost(draft)).rejects.toThrow('Connection interrupted');
      await expect(result.current.createPost({ ...draft })).rejects.toThrow();
      await expect(result.current.createPost(edited)).rejects.toThrow();
      failing = false;
      await result.current.createPost(edited);
      await result.current.createPost(edited);
    });

    const keys = mocks.authenticatedFetch.mock.calls
      .filter(([url, init]) => String(url).endsWith('/posts') && init?.method === 'POST')
      .map(([, init]) => JSON.parse(String(init?.body)).idempotencyKey);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
    expect(keys[3]).toBe(keys[2]);
    expect(keys[4]).not.toBe(keys[3]);
  });

  it('does not let a stale cross-device read event clear newer unread content', async () => {
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    act(() => {
      mocks.handlers.get('social:message')?.(
        envelope('social:message', 'chat', 11, { ...memberMessage, id: 'message-2' })
      );
      mocks.handlers.get('social:read-state')?.(
        envelope('social:read-state', 'chat', 12, {
          userId: 'user-1',
          channel: 'chat',
          sequence: 10,
        })
      );
    });

    expect(result.current.summary?.latestSequence.chat).toBe(11);
    expect(result.current.summary?.unread.chat).toBe(2);
  });

  it('preserves unread content that arrives while an older read request is in flight', async () => {
    let resolveReadRequest: ((value: Response) => void) | undefined;
    mocks.authenticatedFetch.mockImplementation((url: string) => {
      if (url.endsWith('/read-state')) {
        return new Promise<Response>((resolve) => {
          resolveReadRequest = resolve;
        });
      }
      return Promise.resolve(initialResponse(url));
    });

    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    let readPromise: Promise<void> | undefined;
    act(() => {
      readPromise = result.current.markRead('chat');
    });
    await waitFor(() => expect(result.current.summary?.unread.chat).toBe(0));

    act(() => {
      mocks.handlers.get('social:message')?.(
        envelope('social:message', 'chat', 11, { ...memberMessage, id: 'message-2' })
      );
      resolveReadRequest?.(response({ channel: 'chat', sequence: 10 }));
    });
    await act(async () => {
      await readPromise;
    });

    expect(result.current.summary?.latestSequence.chat).toBe(11);
    expect(result.current.summary?.unread.chat).toBe(1);
  });

  it('coalesces visibility restoration with the reconnect catch-up resync', async () => {
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8);

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    // The tab returns while the socket is still reconnecting: only the reconnect resyncs.
    mocks.socket.connected = false;
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
      mocks.handlers.get('connect')?.();
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(12);
    expect(mocks.socket.emit).toHaveBeenLastCalledWith(
      'social:join',
      {
        leagueId: 'league-1',
      },
      expect.any(Function)
    );
  });

  it('loads authorized REST content while the socket is disconnected', async () => {
    mocks.socket.emit.mockImplementation(() => undefined);

    const { result, unmount } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(4);
    expect(result.current.messages.map((message) => message.id)).toEqual(['message-1']);
    expect(result.current.activity.map((message) => message.id)).toEqual(['activity-1']);
    expect(result.current.error).toBeNull();
    unmount();
  });

  it('catches up by polling the summary while the realtime room is unavailable', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    try {
      // The join is never acknowledged: no Socket.IO process, or the socket cannot connect.
      mocks.socket.emit.mockImplementation(() => undefined);

      const { result, unmount } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(4);

      // The unanswered join times out as "unavailable", not as an authorization failure.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });
      expect(result.current.error).toBeNull();

      // Nothing advanced on the server: one summary request and no snapshot reload.
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });
      await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(5));
      expect(mocks.authenticatedFetch.mock.lastCall?.[0]).toMatch(/\/summary$/);
      expect(result.current.messages.map((message) => message.id)).toEqual(['message-1']);

      // Chat advanced: the next tick reloads the snapshot and the new message appears.
      const laterMessage: SocialMessage = {
        ...memberMessage,
        id: 'message-2',
        content: 'Sent while realtime was down',
        createdAt: '2026-07-19T10:05:00.000Z',
      };
      mocks.authenticatedFetch.mockImplementation((url: string) => {
        if (url.endsWith('/summary')) {
          return Promise.resolve(
            response({ ...summary, latestSequence: { ...summary.latestSequence, chat: 11 } })
          );
        }
        if (url.includes('/messages?')) {
          return Promise.resolve(
            response({ items: [memberMessage, laterMessage], nextCursor: null })
          );
        }
        return Promise.resolve(initialResponse(url));
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      await waitFor(() =>
        expect(result.current.messages.map((message) => message.id)).toEqual([
          'message-1',
          'message-2',
        ])
      );
      expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(10);
      expect(result.current.summary?.latestSequence.chat).toBe(11);
      unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not poll while the realtime room is live and resumes after a disconnect', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    try {
      const { result, unmount } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
      await waitFor(() => expect(result.current.loading).toBe(false));
      await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8));

      await act(async () => {
        await vi.advanceTimersByTimeAsync(30_000);
      });
      expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8);

      act(() => {
        mocks.handlers.get('disconnect')?.();
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10_000);
      });
      await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(9));
      expect(mocks.authenticatedFetch.mock.lastCall?.[0]).toMatch(/\/summary$/);
      unmount();
    } finally {
      vi.useRealTimers();
    }
  });

  it('always starts a trailing snapshot after join acknowledgement', async () => {
    let acknowledgeJoin: ((result: { ok: boolean }) => void) | undefined;
    const pendingRequests: Array<{
      url: string;
      resolve: (value: Response) => void;
    }> = [];
    mocks.socket.emit.mockImplementation(
      (event: string, _payload: unknown, acknowledge?: (result: { ok: boolean }) => void) => {
        if (event === 'social:join') acknowledgeJoin = acknowledge;
      }
    );
    mocks.authenticatedFetch.mockImplementation(
      (url: string) =>
        new Promise<Response>((resolve) => {
          pendingRequests.push({ url, resolve });
        })
    );

    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(pendingRequests).toHaveLength(4));
    await waitFor(() => expect(acknowledgeJoin).toBeTypeOf('function'));

    act(() => acknowledgeJoin?.({ ok: true }));
    expect(pendingRequests).toHaveLength(4);

    act(() => {
      pendingRequests.slice(0, 4).forEach(({ url, resolve }) => resolve(initialResponse(url)));
    });
    await waitFor(() => expect(pendingRequests).toHaveLength(8));

    act(() => {
      pendingRequests.slice(4, 8).forEach(({ url, resolve }) => resolve(initialResponse(url)));
    });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8);
  });

  it('waits for successful room authorization before reconnect catch-up resync', async () => {
    let acknowledgeJoin: ((result: { ok: boolean }) => void) | undefined;
    mocks.socket.emit.mockImplementation(
      (event: string, _payload: unknown, acknowledge?: (result: { ok: boolean }) => void) => {
        if (event === 'social:join') acknowledgeJoin = acknowledge;
      }
    );

    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(acknowledgeJoin).toBeTypeOf('function'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(4);

    act(() => acknowledgeJoin?.({ ok: false }));
    await waitFor(() =>
      expect(result.current.error).toBe('League social realtime authorization failed.')
    );
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(4);

    acknowledgeJoin = undefined;
    act(() => {
      void mocks.handlers.get('connect')?.();
    });
    await waitFor(() => expect(acknowledgeJoin).toBeTypeOf('function'));
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(4);
    act(() => acknowledgeJoin?.({ ok: true }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8);
  });

  it('reconciles stale reconnect snapshots with realtime events received during resync', async () => {
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const pendingRequests: Array<{
      url: string;
      resolve: (value: Response) => void;
    }> = [];
    mocks.authenticatedFetch.mockImplementation(
      (url: string) =>
        new Promise<Response>((resolve) => {
          pendingRequests.push({ url, resolve });
        })
    );

    act(() => {
      void mocks.handlers.get('connect')?.();
    });
    await waitFor(() => expect(pendingRequests).toHaveLength(4));

    const realtimePost: SocialPost = {
      id: 'post-realtime',
      leagueId: 'league-1',
      seasonId: 'season-1',
      category: { id: 'category-1', key: 'general', name: 'General', position: 1 },
      author: {
        userId: 'user-2',
        displayName: 'Other Member',
        teamName: 'Other Team',
      },
      title: 'Realtime post',
      body: 'Arrived while snapshots were loading.',
      isPinned: false,
      isLocked: false,
      isAnnouncement: false,
      replyCount: 0,
      latestActivityAt: '2026-07-19T10:03:00.000Z',
      createdAt: '2026-07-19T10:03:00.000Z',
      updatedAt: '2026-07-19T10:03:00.000Z',
      moderationStatus: 'active',
      isOwn: false,
    };
    act(() => {
      mocks.handlers.get('social:message')?.(
        envelope('social:message', 'chat', 11, {
          ...memberMessage,
          content: 'Realtime version',
        })
      );
      mocks.handlers.get('social:activity')?.(
        envelope('social:activity', 'activity', 12, {
          ...systemActivity,
          content: 'Realtime activity version',
        })
      );
      mocks.handlers.get('social:post')?.(envelope('social:post', 'board', 13, realtimePost));
      pendingRequests.forEach(({ url, resolve }) => resolve(initialResponse(url)));
    });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.messages).toEqual([
      expect.objectContaining({ id: 'message-1', content: 'Realtime version' }),
    ]);
    expect(result.current.activity).toEqual([
      expect.objectContaining({
        id: 'activity-1',
        content: 'Realtime activity version',
      }),
    ]);
    expect(result.current.posts).toEqual([expect.objectContaining({ id: 'post-realtime' })]);
    expect(result.current.summary?.latestSequence).toEqual({
      chat: 11,
      activity: 12,
      board: 13,
    });
    expect(result.current.summary?.unread).toEqual({
      chat: 2,
      conversations: 0,
      activity: 1,
      board: 1,
    });
  });
  it('replaces the list when a resync page no longer overlaps it, rather than hiding a gap', async () => {
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8));
    expect(result.current.messages.map((message) => message.id)).toEqual(['message-1']);

    const later = (id: string, minute: string): SocialMessage => ({
      ...memberMessage,
      id,
      createdAt: `2026-07-19T11:${minute}:00.000Z`,
    });
    mocks.authenticatedFetch.mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('/messages?')
          ? response({
              items: [later('message-60', '10'), later('message-61', '11')],
              nextCursor: 'older-than-60',
            })
          : initialResponse(url)
      )
    );

    await act(async () => {
      mocks.handlers.get('disconnect')?.();
      mocks.handlers.get('connect')?.();
    });

    await waitFor(() =>
      expect(result.current.messages.map((message) => message.id)).toEqual([
        'message-60',
        'message-61',
      ])
    );
    expect(result.current.messagesCursor).toBe('older-than-60');
  });

  it('edits and deletes the member’s own message through the message route', async () => {
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8));

    mocks.authenticatedFetch.mockResolvedValueOnce(
      response({ ...memberMessage, content: 'Edited', editedAt: '2026-07-19T10:05:00.000Z' })
    );
    await act(async () => {
      await result.current.editMessage('message-1', 'Edited');
    });
    expect(mocks.authenticatedFetch).toHaveBeenLastCalledWith(
      '/api/leagues/league-1/social/messages/message-1',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ content: 'Edited' }) }),
      'user-1'
    );
    expect(result.current.messages[0].content).toBe('Edited');

    mocks.authenticatedFetch.mockResolvedValueOnce(
      response({ ...memberMessage, moderationStatus: 'removed' })
    );
    await act(async () => {
      await result.current.deleteMessage('message-1');
    });
    expect(mocks.authenticatedFetch).toHaveBeenLastCalledWith(
      '/api/leagues/league-1/social/messages/message-1',
      expect.objectContaining({ method: 'DELETE' }),
      'user-1'
    );
    expect(result.current.messages[0].moderationStatus).toBe('removed');
  });

  it('takes a blocked coach’s messages off the screen once the server has the block', async () => {
    let blocked = false;
    const theirs = {
      ...memberMessage,
      author: { ...memberMessage.author!, memberId: 'member-2' },
    };
    mocks.authenticatedFetch.mockImplementation((url: string) => {
      if (url.endsWith('/social/blocks')) {
        blocked = true;
        return Promise.resolve(response({ id: 'block-1' }));
      }
      return Promise.resolve(
        url.includes('/messages?')
          ? response({ items: blocked ? [] : [theirs], nextCursor: null })
          : initialResponse(url)
      );
    });
    const { result } = renderHook(() => useLeagueSocial('league-1'));
    await waitFor(() => expect(result.current.messages).toHaveLength(1));

    await act(() => result.current.blockCoach('member-2'));

    const [, init] = mocks.authenticatedFetch.mock.calls.find(([url]) =>
      String(url).endsWith('/social/blocks')
    )!;
    expect(JSON.parse(init.body)).toEqual({ memberId: 'member-2' });
    expect(result.current.messages).toEqual([]);
  });

  it('edits and deletes the member’s own reply, and shows another coach’s edit in the open thread', async () => {
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8));
    const reply = {
      id: 'reply-1',
      postId: 'post-1',
      leagueId: 'league-1',
      seasonId: 'season-1',
      author: { userId: 'user-1', displayName: 'Me' },
      body: 'First',
      createdAt: '2026-07-19T10:00:00.000Z',
      updatedAt: '2026-07-19T10:00:00.000Z',
      moderationStatus: 'active' as const,
      isOwn: true,
    };
    mocks.authenticatedFetch.mockResolvedValueOnce(response({ items: [reply], nextCursor: null }));
    await act(() => result.current.loadReplies('post-1'));

    mocks.authenticatedFetch.mockResolvedValueOnce(response({ ...reply, body: 'Edited' }));
    await act(() => result.current.editReply('reply-1', 'Edited'));
    expect(mocks.authenticatedFetch).toHaveBeenLastCalledWith(
      '/api/leagues/league-1/social/replies/reply-1',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ body: 'Edited' }) }),
      'user-1'
    );
    expect(result.current.threads['post-1'].items[0].body).toBe('Edited');

    mocks.authenticatedFetch.mockResolvedValueOnce(
      response({ ...reply, moderationStatus: 'removed' })
    );
    await act(() => result.current.deleteReply('reply-1'));
    expect(mocks.authenticatedFetch).toHaveBeenLastCalledWith(
      '/api/leagues/league-1/social/replies/reply-1',
      expect.objectContaining({ method: 'DELETE' }),
      'user-1'
    );
    expect(result.current.threads['post-1'].items[0].moderationStatus).toBe('removed');

    act(() => {
      mocks.handlers.get('social:moderation')?.(
        envelope('social:moderation', 'board', 12, {
          ...reply,
          author: { userId: 'user-2', displayName: 'Alex' },
          body: 'Edited elsewhere',
        } as unknown as SocialRealtimeEnvelope['payload'])
      );
    });
    expect(result.current.threads['post-1'].items[0]).toMatchObject({
      body: 'Edited elsewhere',
      isOwn: false,
    });
  });

  it('applies another member’s edit in place without reloading the snapshot', async () => {
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8));

    act(() => {
      mocks.handlers.get('social:moderation')?.(
        envelope('social:moderation', 'chat', 12, {
          ...memberMessage,
          content: 'Edited elsewhere',
          isOwn: true,
        })
      );
    });

    expect(result.current.messages[0]).toMatchObject({ content: 'Edited elsewhere', isOwn: false });
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8);

    act(() => {
      mocks.handlers.get('social:moderation')?.(
        envelope('social:moderation', 'chat', 13, {
          action: 'mute',
        } as unknown as SocialRealtimeEnvelope['payload'])
      );
    });
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(12));
  });

  it('keeps a DM’s message, moderation and read events out of league chat', async () => {
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8));

    act(() => {
      mocks.handlers.get('social:message')?.(
        envelope('social:message', 'chat', 11, { ...memberMessage, id: 'dm-message' }, 'dm-1')
      );
      mocks.handlers.get('social:moderation')?.(
        envelope(
          'social:moderation',
          'chat',
          12,
          { ...memberMessage, content: 'Edited in a DM' },
          'dm-1'
        )
      );
      mocks.handlers.get('social:read-state')?.(
        envelope(
          'social:read-state',
          'chat',
          13,
          { userId: 'user-1', channel: 'chat', sequence: 13 },
          'dm-1'
        )
      );
    });

    expect(result.current.messages).toEqual([
      expect.objectContaining({ id: 'message-1', content: 'Member message' }),
    ]);
    expect(result.current.summary?.unread.chat).toBe(1);
    expect(result.current.summary?.latestSequence.chat).toBe(10);
    expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8);

    // League chat's own events still apply.
    act(() => {
      mocks.handlers.get('social:message')?.(
        envelope(
          'social:message',
          'chat',
          14,
          { ...memberMessage, id: 'league-message' },
          'league-chat'
        )
      );
    });
    expect(result.current.messages.map((message) => message.id)).toEqual([
      'message-1',
      'league-message',
    ]);
    expect(result.current.summary?.unread.chat).toBe(2);
  });

  it('resyncs instead of inserting while league chat’s conversation is unknown', async () => {
    mocks.authenticatedFetch.mockImplementation((url: string) =>
      Promise.resolve(
        url.endsWith('/summary')
          ? response({ ...summary, leagueConversationId: null })
          : initialResponse(url)
      )
    );
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8));

    act(() => {
      mocks.handlers.get('social:message')?.(
        envelope('social:message', 'chat', 11, { ...memberMessage, id: 'unknown-chat' }, 'conv-1')
      );
    });

    expect(result.current.messages.map((message) => message.id)).toEqual(['message-1']);
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(12));
    expect(result.current.messages.map((message) => message.id)).toEqual(['message-1']);
  });

  it('changes post sort without tearing down and rejoining the socket room', async () => {
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(result.current.loading).toBe(false));
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8));

    const joinsBefore = mocks.socket.emit.mock.calls.filter(([e]) => e === 'social:join').length;
    const leavesBefore = mocks.socket.emit.mock.calls.filter(([e]) => e === 'social:leave').length;

    act(() => {
      result.current.setPostSort('createdAt');
    });

    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(12));
    const joinsAfter = mocks.socket.emit.mock.calls.filter(([e]) => e === 'social:join').length;
    const leavesAfter = mocks.socket.emit.mock.calls.filter(([e]) => e === 'social:leave').length;

    expect(joinsAfter).toBe(joinsBefore);
    expect(leavesAfter).toBe(leavesBefore);
  });

  it.each([
    ['loadEarlierMessages', 'earlierMessagesError'],
    ['loadEarlierActivity', 'earlierActivityError'],
    ['loadMorePosts', 'morePostsError'],
  ] as const)(
    'keeps a failed %s to its own list, and clears it on retry or reload',
    async (load, field) => {
      let refuse = false;
      mocks.authenticatedFetch.mockImplementation((url: string) => {
        if (refuse && url.includes('cursor=')) {
          return Promise.reject(new Error('You are offline.'));
        }
        if (url.endsWith('/summary')) return Promise.resolve(initialResponse(url));
        const items = url.includes('/activity?')
          ? [systemActivity]
          : url.includes('/posts?')
            ? []
            : [memberMessage];
        return Promise.resolve(response({ items, nextCursor: 'next' }));
      });
      const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
      await waitFor(() => expect(result.current.loading).toBe(false));

      refuse = true;
      await act(() => result.current[load]());
      const errors = () => ({
        earlierMessagesError: result.current.earlierMessagesError,
        earlierActivityError: result.current.earlierActivityError,
        morePostsError: result.current.morePostsError,
        error: result.current.error,
      });
      const none = {
        earlierMessagesError: null,
        earlierActivityError: null,
        morePostsError: null,
        error: null,
      };
      expect(errors()).toEqual({ ...none, [field]: 'You are offline.' });

      refuse = false;
      let retried: Promise<void> | undefined;
      act(() => {
        retried = result.current[load]();
      });
      expect(errors()).toEqual(none);
      await act(() => retried);

      refuse = true;
      await act(() => result.current[load]());
      expect(errors()).toEqual({ ...none, [field]: 'You are offline.' });
      await act(() => result.current.retry());
      expect(errors()).toEqual(none);
    }
  );

  it('shows a removal made on an earlier loaded page while the connection was down', async () => {
    const at = (id: string, minute: string): SocialMessage => ({
      ...memberMessage,
      id,
      createdAt: `2026-07-19T11:${minute}:00.000Z`,
    });
    let oldest = at('oldest', '00');
    mocks.authenticatedFetch.mockImplementation((url: string) => {
      if (!url.includes('/messages?')) return Promise.resolve(initialResponse(url));
      return Promise.resolve(
        response(
          url.includes('cursor=older')
            ? { items: [oldest, at('older', '01')], nextCursor: null }
            : { items: [at('newer', '02'), at('newest', '03')], nextCursor: 'older' }
        )
      );
    });
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8));
    await waitFor(() => expect(result.current.loading).toBe(false));
    // Nothing earlier is on screen yet, so nothing earlier was read.
    expect(result.current.messages.map((message) => message.id)).toEqual(['newer', 'newest']);
    await act(() => result.current.loadEarlierMessages());
    expect(result.current.messages).toHaveLength(4);

    act(() => mocks.handlers.get('disconnect')?.());
    oldest = { ...oldest, content: 'Message removed', moderationStatus: 'removed' };
    await act(async () => mocks.handlers.get('connect')?.());

    await waitFor(() =>
      expect(result.current.messages[0]).toMatchObject({
        id: 'oldest',
        content: 'Message removed',
        moderationStatus: 'removed',
      })
    );
    expect(result.current.messages.map((message) => message.id)).toEqual([
      'oldest',
      'older',
      'newer',
      'newest',
    ]);
    expect(result.current.messagesCursor).toBeNull();
  });

  it('shows a missed removal even when a new message arrives during the reload', async () => {
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const pending: Array<() => void> = [];
    mocks.authenticatedFetch.mockImplementation(
      (url: string) =>
        new Promise<Response>((resolve) => {
          pending.push(() =>
            resolve(
              url.includes('/messages?')
                ? response({
                    items: [
                      { ...memberMessage, content: 'Message removed', moderationStatus: 'removed' },
                    ],
                    nextCursor: null,
                  })
                : initialResponse(url)
            )
          );
        })
    );
    act(() => {
      mocks.handlers.get('disconnect')?.();
      mocks.handlers.get('connect')?.();
    });
    await waitFor(() => expect(pending).toHaveLength(4));
    act(() => {
      mocks.handlers.get('social:message')?.(
        envelope('social:message', 'chat', 12, {
          ...memberMessage,
          id: 'message-2',
          createdAt: '2026-07-19T10:06:00.000Z',
        })
      );
    });
    act(() => pending.forEach((resolve) => resolve()));

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.messages).toEqual([
      expect.objectContaining({ id: 'message-1', moderationStatus: 'removed' }),
      expect.objectContaining({ id: 'message-2', moderationStatus: 'active' }),
    ]);
  });

  it('takes a removal read by the reload that starts as the one before it finishes', async () => {
    let acknowledgeJoin: ((result: { ok: boolean }) => void) | undefined;
    mocks.socket.emit.mockImplementation(
      (event: string, _payload: unknown, acknowledge?: (result: { ok: boolean }) => void) => {
        if (event === 'social:join') acknowledgeJoin = acknowledge;
      }
    );
    const pending: Array<() => void> = [];
    let message = memberMessage;
    mocks.authenticatedFetch.mockImplementation((url: string) => {
      const answer = url.includes('/messages?')
        ? response({ items: [message], nextCursor: null })
        : initialResponse(url);
      return new Promise<Response>((resolve) => pending.push(() => resolve(answer)));
    });
    const { result } = renderHook(() => useLeagueSocial('league-1', 'user-1'));
    await waitFor(() => expect(pending).toHaveLength(4));

    // The first load has read the message; it is removed before the join's own load reads again.
    act(() => acknowledgeJoin?.({ ok: true }));
    message = { ...memberMessage, content: 'Message removed', moderationStatus: 'removed' };
    await act(async () => pending.splice(0).forEach((resolve) => resolve()));
    expect(result.current.messages[0]).toMatchObject({ moderationStatus: 'active' });
    expect(pending).toHaveLength(4);
    await act(async () => pending.splice(0).forEach((resolve) => resolve()));

    expect(result.current.messages).toEqual([
      expect.objectContaining({ id: 'message-1', moderationStatus: 'removed' }),
    ]);
  });

  describe('with many earlier pages loaded', () => {
    /** Six pages of two messages, newest first; a page's cursor is the index of the next one. */
    const pageCount = 6;
    const page = (index: number) => ({
      items: ['a', 'b'].map((half, offset) => ({
        ...memberMessage,
        id: `page-${index}-${half}`,
        createdAt: new Date(
          Date.UTC(2026, 6, 19, 12, (pageCount - index) * 2 + offset)
        ).toISOString(),
      })),
      nextCursor: index + 1 < pageCount ? String(index + 1) : null,
    });
    const messageRequests = () =>
      mocks.authenticatedFetch.mock.calls.filter(([url]) => String(url).includes('/messages?'))
        .length;
    const renderWithPages = async (count: number) => {
      mocks.authenticatedFetch.mockImplementation((url: string) =>
        Promise.resolve(
          url.includes('/messages?')
            ? response(page(Number(/cursor=(\d+)/.exec(url)?.[1] ?? 0)))
            : initialResponse(url)
        )
      );
      const view = renderHook(() => useLeagueSocial('league-1', 'user-1'));
      await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8));
      await waitFor(() => expect(view.result.current.loading).toBe(false));
      for (let loaded = 1; loaded < count; loaded += 1) {
        await act(() => view.result.current.loadEarlierMessages());
      }
      expect(view.result.current.messages).toHaveLength(count * 2);
      return view;
    };
    const reconnect = () =>
      act(async () => {
        mocks.handlers.get('disconnect')?.();
        mocks.handlers.get('connect')?.();
      });

    it('reads back four pages at most and drops what it did not read', async () => {
      const { result } = await renderWithPages(6);
      const before = messageRequests();

      await reconnect();

      expect(messageRequests() - before).toBe(4);
      expect(result.current.messages).toHaveLength(8);
      expect(result.current.messages[0].id).toBe('page-3-a');
      expect(result.current.messagesCursor).toBe('4');

      await act(() => result.current.loadEarlierMessages());
      expect(result.current.messages).toHaveLength(10);
      expect(result.current.messages[0].id).toBe('page-4-a');
    });

    it('keeps the whole list and its cursor when the re-read reaches the oldest message', async () => {
      const { result } = await renderWithPages(3);
      const ids = result.current.messages.map((message) => message.id);

      await reconnect();

      expect(result.current.messages.map((message) => message.id)).toEqual(ids);
      expect(result.current.messagesCursor).toBe('3');
    });

    it('discards an earlier page that arrives after a resync moved the cursor', async () => {
      const { result } = await renderWithPages(5);
      const answer = mocks.authenticatedFetch.getMockImplementation()!;
      let deliver: (() => void) | undefined;
      mocks.authenticatedFetch.mockImplementation((url: string) =>
        url.includes('cursor=5')
          ? new Promise((resolve) => {
              deliver = () => resolve(response(page(5)));
            })
          : answer(url)
      );
      let earlier: Promise<void> | undefined;
      act(() => void (earlier = result.current.loadEarlierMessages()));

      await reconnect();
      await act(async () => {
        deliver?.();
        await earlier;
      });

      expect(result.current.messages[0].id).toBe('page-3-a');
      expect(result.current.messagesCursor).toBe('4');
      expect(result.current.loadingEarlierMessages).toBe(false);
    });
  });

  describe('when the league starts its next season', () => {
    let activeSeason = 'season-1';
    const nextSeasonMessage: SocialMessage = {
      ...memberMessage,
      id: 'next-season-message',
      seasonId: 'season-2',
      createdAt: '2026-12-22T10:00:00.000Z',
    };
    /** What the server answers once the league has moved: chat is empty, its sequences start again. */
    const seasonResponse = (url: string): Response => {
      if (activeSeason === 'season-1') return initialResponse(url);
      return url.endsWith('/summary')
        ? response({
            ...summary,
            seasonId: 'season-2',
            leagueConversationId: null,
            unread: { chat: 0, conversations: 0, board: 0, activity: 0 },
            latestSequence: { chat: 0, board: 0, activity: 0 },
          })
        : response({ items: [], nextCursor: null });
    };
    const joinCount = () =>
      mocks.socket.emit.mock.calls.filter(([event]) => event === 'social:join').length;
    const signal = () =>
      mocks.handlers.get('social:season-started')?.(
        envelope('social:season-started', 'activity', 20, { seasonId: 'season-2' })
      );
    const renderLive = async () => {
      const view = renderHook(() => useLeagueSocial('league-1', 'user-1'));
      await waitFor(() => expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(8));
      await waitFor(() => expect(view.result.current.loading).toBe(false));
      expect(view.result.current.messages).toHaveLength(1);
      return view;
    };

    beforeEach(() => {
      activeSeason = 'season-1';
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      mocks.socket.emit.mockImplementation(
        (event: string, _payload: unknown, acknowledge?: (result: unknown) => void) => {
          if (event === 'social:join') acknowledge?.({ ok: true, seasonId: activeSeason });
        }
      );
      mocks.authenticatedFetch.mockImplementation((url: string) =>
        Promise.resolve(seasonResponse(url))
      );
    });

    it('rejoins on the signal, starts empty and receives the new season’s messages', async () => {
      const { result } = await renderLive();

      activeSeason = 'season-2';
      act(() => void signal());

      expect(joinCount()).toBe(2);
      await waitFor(() => expect(result.current.summary?.seasonId).toBe('season-2'));
      expect(result.current.messages).toEqual([]);
      expect(result.current.activity).toEqual([]);

      act(() => {
        mocks.handlers.get('social:message')?.({
          ...envelope('social:message', 'chat', 21, nextSeasonMessage),
          seasonId: 'season-2',
        });
        // An old season's event the server had already sent on its way.
        mocks.handlers.get('social:message')?.(
          envelope('social:message', 'chat', 19, { ...memberMessage, id: 'late-old-message' })
        );
      });
      const requests = mocks.authenticatedFetch.mock.calls.length;
      await act(async () =>
        mocks.handlers.get('social:moderation')?.(
          envelope('social:moderation', 'chat', 18, memberMessage, 'league-chat')
        )
      );
      expect(mocks.authenticatedFetch).toHaveBeenCalledTimes(requests);
      expect(result.current.messages.map((message) => message.id)).toEqual(['next-season-message']);
    });

    it('moves without the signal when a resync shows another season', async () => {
      const { result } = await renderLive();

      activeSeason = 'season-2';
      act(() => void document.dispatchEvent(new Event('visibilitychange')));

      await waitFor(() => expect(result.current.summary?.seasonId).toBe('season-2'));
      await waitFor(() => expect(joinCount()).toBe(2));
      expect(result.current.messages).toEqual([]);
    });

    it('moves without the signal when a sent message lands in another season', async () => {
      const { result } = await renderLive();

      activeSeason = 'season-2';
      mocks.authenticatedFetch.mockImplementation((url: string) =>
        Promise.resolve(
          url.endsWith('/messages') ? response(nextSeasonMessage) : seasonResponse(url)
        )
      );
      await act(() => result.current.sendMessage({ content: 'Hello', idempotencyKey: 'chat:1' }));

      expect(joinCount()).toBe(2);
      await waitFor(() => expect(result.current.summary?.seasonId).toBe('season-2'));
      expect(result.current.messages.map((message) => message.id)).toEqual(['next-season-message']);
    });

    it('moves while polling, although the new season’s sequences are lower', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const { result, unmount } = await renderLive();
        act(() => mocks.handlers.get('disconnect')?.());

        activeSeason = 'season-2';
        await act(async () => {
          await vi.advanceTimersByTimeAsync(10_000);
        });

        await waitFor(() => expect(result.current.summary?.seasonId).toBe('season-2'));
        expect(result.current.messages).toEqual([]);
        unmount();
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps a new season message that arrives while the first reload is running', async () => {
      const { result } = await renderLive();
      const pending: Array<() => void> = [];
      let sent = false;
      mocks.authenticatedFetch.mockImplementation((url: string) => {
        // Each answer is what the server held when the request was made.
        const answer =
          sent && url.endsWith('/summary')
            ? response({ ...summary, seasonId: 'season-2', leagueConversationId: 'chat-2' })
            : sent && url.includes('/messages?')
              ? response({ items: [nextSeasonMessage], nextCursor: null })
              : seasonResponse(url);
        return new Promise<Response>((resolve) => pending.push(() => resolve(answer)));
      });

      activeSeason = 'season-2';
      act(() => void signal());
      await waitFor(() => expect(pending).toHaveLength(4));
      sent = true;
      act(() => {
        mocks.handlers.get('social:message')?.({
          ...envelope('social:message', 'chat', 21, nextSeasonMessage, 'chat-2'),
          seasonId: 'season-2',
        });
      });
      act(() => pending.splice(0).forEach((resolve) => resolve()));
      await waitFor(() => expect(pending).toHaveLength(4));
      act(() => pending.splice(0).forEach((resolve) => resolve()));

      await waitFor(() =>
        expect(result.current.messages.map((message) => message.id)).toEqual([
          'next-season-message',
        ])
      );
    });
  });
});
