import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SocialMessage } from '@/types/social';

import { useDirectMessages } from './useDirectMessages';

const mocks = vi.hoisted(() => ({ authenticatedFetch: vi.fn() }));

vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: mocks.authenticatedFetch }));

const BASE = '/api/leagues/league-1/social';
const POLL_MS = 10_000;

function dm(id: string, minute: number, overrides: Partial<SocialMessage> = {}): SocialMessage {
  return {
    id,
    leagueId: 'league-1',
    seasonId: 'season-1',
    type: 'member',
    content: id,
    author: { userId: 'user-2', displayName: 'Alex', teamName: 'Cats' },
    createdAt: new Date(Date.UTC(2026, 3, 10, 10, minute)).toISOString(),
    moderationStatus: 'active',
    isOwn: false,
    ...overrides,
  };
}

function ok(data: unknown): Response {
  return new Response(JSON.stringify({ success: true, data }), { status: 200 });
}

function deferred(): { promise: Promise<Response>; resolve: (response: Response) => void } {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

type Page = { items: SocialMessage[]; nextCursor: string | null };

/** What the fake server holds; a test changes it to make the next poll see something new. */
let latestSequence = 1;
let pages: Record<string, Page> = {};
/** Answers for one `METHOD path`, ahead of the defaults below. */
let overrides: Record<string, () => Promise<Response> | Response> = {};

function calls(method: string, path: string): number {
  return mocks.authenticatedFetch.mock.calls.filter(
    ([url, init]) => url === `${BASE}${path}` && (init?.method ?? 'GET') === method
  ).length;
}

async function poll(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(POLL_MS);
  });
}

async function renderDms(active = true) {
  const view = renderHook(
    (props: { active: boolean }) =>
      useDirectMessages({ leagueId: 'league-1', currentUserId: 'user-1', active: props.active }),
    { initialProps: { active } }
  );
  await waitFor(() => expect(view.result.current.conversations).toHaveLength(2));
  return view;
}

describe('useDirectMessages', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    latestSequence = 1;
    overrides = {};
    pages = {
      a: { items: [dm('a-2', 2), dm('a-3', 3)], nextCursor: 'before-a-2' },
      b: { items: [dm('b-1', 1)], nextCursor: null },
    };
    mocks.authenticatedFetch.mockReset();
    mocks.authenticatedFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      const path = url.slice(BASE.length);
      const override = overrides[`${init?.method ?? 'GET'} ${path}`];
      if (override) return override();
      if (path === '/conversations') {
        return ok({
          leagueId: 'league-1',
          seasonId: 'season-1',
          latestSequence,
          conversations: ['a', 'b'].map((id) => ({
            kind: 'dm',
            id,
            otherCoach: { userId: `user-${id}`, displayName: id, teamName: id },
            isFormerMember: false,
            lastMessage: null,
            unread: 0,
            latestSequence,
            latestActivityAt: null,
          })),
        });
      }
      const thread = path.match(/^\/conversations\/(\w+)\/(messages|read)$/);
      if (thread?.[2] === 'messages') return ok(pages[thread[1]]);
      if (thread?.[2] === 'read') return ok({ conversationId: thread[1], sequence: 1 });
      throw new Error(`Unexpected request: ${init?.method ?? 'GET'} ${path}`);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('edits, deletes and removes a message in the open thread', async () => {
    const { result } = await renderDms();
    await act(() => result.current.openConversation('a'));

    overrides[`PATCH /messages/a-2`] = () => ok(dm('a-2', 2, { content: 'Edited' }));
    await act(() => result.current.editMessage('a-2', 'Edited'));
    expect(result.current.messages.map((message) => message.content)).toEqual(['Edited', 'a-3']);

    overrides[`DELETE /messages/a-2`] = () => ok(dm('a-2', 2, { moderationStatus: 'removed' }));
    await act(() => result.current.deleteMessage('a-2'));
    expect(result.current.messages[0].moderationStatus).toBe('removed');

    overrides[`POST /moderation`] = () => ok(dm('a-3', 3, { moderationStatus: 'removed' }));
    await act(() => result.current.removeMessage('a-3', 'Abuse'));
    expect(result.current.messages[1].moderationStatus).toBe('removed');
    expect(mocks.authenticatedFetch).toHaveBeenCalledWith(
      `${BASE}/moderation`,
      expect.objectContaining({
        body: JSON.stringify({
          action: 'remove',
          contentType: 'message',
          contentId: 'a-3',
          reason: 'Abuse',
        }),
      }),
      'user-1'
    );
  });

  it('keeps a slow edit out of a thread opened after it', async () => {
    const { result } = await renderDms();
    await act(() => result.current.openConversation('a'));
    const edit = deferred();
    overrides[`PATCH /messages/a-2`] = () => edit.promise;

    let editing!: Promise<void>;
    act(() => {
      editing = result.current.editMessage('a-2', 'Edited');
    });
    await act(() => result.current.openConversation('b'));
    await act(async () => {
      edit.resolve(ok(dm('a-2', 2, { content: 'Edited' })));
      await editing;
    });

    expect(result.current.messages.map((message) => message.id)).toEqual(['b-1']);
  });

  it('keeps a slow send out of a thread opened after it, and lets that thread send', async () => {
    const { result } = await renderDms();
    await act(() => result.current.openConversation('a'));
    const send = deferred();
    overrides['POST /conversations/a/messages'] = () => send.promise;

    let sending!: Promise<unknown>;
    act(() => {
      sending = result.current.sendMessage('Hi', 'key-1');
    });
    expect(result.current.sending).toBe(true);
    await act(() => result.current.openConversation('b'));
    expect(result.current.sending).toBe(false);
    await act(async () => {
      send.resolve(ok({ conversationId: 'a', message: dm('a-4', 4, { isOwn: true }) }));
      await sending;
    });

    expect(result.current.activeConversationId).toBe('b');
    expect(result.current.messages.map((message) => message.id)).toEqual(['b-1']);
  });

  it('sends a GIF as a message of its own', async () => {
    const { result } = await renderDms();
    await act(() => result.current.openConversation('a'));
    overrides['POST /conversations/a/messages'] = () =>
      ok({ conversationId: 'a', message: dm('a-4', 4, { isOwn: true, content: '' }) });

    await act(() =>
      result.current.sendMessage('', 'key-1', { provider: 'giphy', id: 'xT9IgG50Fb7Mi0prBC' })
    );

    const sent = mocks.authenticatedFetch.mock.calls.find(
      ([, init]) => init?.method === 'POST' && init.body?.toString().includes('key-1')
    );
    expect(JSON.parse(String(sent?.[1]?.body))).toEqual({
      content: '',
      gif: { provider: 'giphy', id: 'xT9IgG50Fb7Mi0prBC' },
      idempotencyKey: 'key-1',
    });
  });

  it('does not show a failed send in a thread opened after it', async () => {
    const { result } = await renderDms();
    await act(() => result.current.openConversation('a'));
    const send = deferred();
    overrides['POST /conversations/a/messages'] = () => send.promise;

    let sending!: Promise<unknown>;
    act(() => {
      sending = result.current.sendMessage('Hi', 'key-1').catch((error: unknown) => error);
    });
    await act(() => result.current.openConversation('b'));
    await act(async () => {
      send.resolve(new Response('{}', { status: 500 }));
      await sending;
    });

    expect(result.current.submitError).toBeNull();
  });

  it('keeps both of two quick first messages on screen, and lets the coach send more', async () => {
    const { result } = await renderDms();
    overrides['POST /conversations/direct/open'] = () => ok({ conversationId: null });
    await act(() =>
      result.current.startConversationWithCoach({ memberId: 'member-9', teamName: 'Demons' })
    );
    let sent = 0;
    overrides['POST /conversations/direct'] = () => {
      sent += 1;
      return ok({ conversationId: 'c', message: dm(`c-${sent}`, sent, { isOwn: true }) });
    };
    // The queue starts the second with what was on screen when it was written.
    const { sendMessage } = result.current;
    await act(async () => {
      await sendMessage('one', 'key-1');
    });
    await act(async () => {
      await sendMessage('two', 'key-2');
    });
    expect(result.current.messages.map((message) => message.id)).toEqual(['c-1', 'c-2']);
    expect(result.current.sending).toBe(false);
  });

  it('does not pull the coach back to a first message they left before it was sent', async () => {
    const { result } = await renderDms();
    overrides['POST /conversations/direct/open'] = () => ok({ conversationId: null });
    await act(() =>
      result.current.startConversationWithCoach({ memberId: 'member-9', teamName: 'Demons' })
    );
    const send = deferred();
    overrides['POST /conversations/direct'] = () => send.promise;

    let sending!: Promise<unknown>;
    act(() => {
      sending = result.current.sendMessage('Hi', 'key-1');
    });
    act(() => result.current.closeThread());
    await act(async () => {
      send.resolve(ok({ conversationId: 'c', message: dm('c-1', 1, { isOwn: true }) }));
      await sending;
    });

    expect(result.current.activeConversationId).toBeNull();
    expect(result.current.messages).toEqual([]);
    // The inbox reloads, so the new thread is listed there.
    expect(calls('GET', '/conversations')).toBe(2);
  });

  it('keeps slow earlier messages out of a thread opened after them', async () => {
    const { result } = await renderDms();
    await act(() => result.current.openConversation('a'));
    const earlier = deferred();
    overrides['GET /conversations/a/messages?cursor=before-a-2'] = () => earlier.promise;

    let loading!: Promise<void>;
    act(() => {
      loading = result.current.loadEarlierMessages();
    });
    await act(() => result.current.openConversation('b'));
    expect(result.current.loadingEarlier).toBe(false);
    await act(async () => {
      earlier.resolve(ok({ items: [dm('a-1', 1)], nextCursor: 'before-a-1' }));
      await loading;
    });

    expect(result.current.messages.map((message) => message.id)).toEqual(['b-1']);
    expect(result.current.messagesCursor).toBeNull();
  });

  it('says earlier messages did not load until they are asked for again', async () => {
    const { result } = await renderDms();
    await act(() => result.current.openConversation('a'));

    const earlier = 'GET /conversations/a/messages?cursor=before-a-2';
    overrides[earlier] = () => Promise.reject(new Error('You are offline.'));
    await act(() => result.current.loadEarlierMessages());
    expect(result.current.earlierError).toBe('You are offline.');

    // A poll that works says nothing about the earlier page.
    latestSequence = 2;
    await poll();
    expect(result.current.earlierError).toBe('You are offline.');

    overrides[earlier] = () => ok({ items: [dm('a-1', 1)], nextCursor: null });
    await act(() => result.current.loadEarlierMessages());
    expect(result.current.earlierError).toBeNull();
    expect(result.current.messages).toHaveLength(3);
  });

  it('marks the open thread read when a poll brings in a new message, and only then', async () => {
    const { result } = await renderDms();
    await act(() => result.current.openConversation('a'));
    expect(calls('POST', '/conversations/a/read')).toBe(1);

    await poll();
    expect(calls('POST', '/conversations/a/read')).toBe(1);

    latestSequence = 2;
    pages.a.items.push(dm('a-4', 4));
    await poll();
    expect(result.current.messages.at(-1)?.id).toBe('a-4');
    expect(calls('POST', '/conversations/a/read')).toBe(2);
  });

  it('leaves a message unread while the panel is hidden, and catches up when it is shown', async () => {
    const { result, rerender } = await renderDms();
    await act(() => result.current.openConversation('a'));
    rerender({ active: false });
    latestSequence = 2;
    pages.a.items.push(dm('a-4', 4));
    await poll();
    expect(calls('POST', '/conversations/a/read')).toBe(1);

    rerender({ active: true });
    await waitFor(() => expect(calls('POST', '/conversations/a/read')).toBe(2));
    await waitFor(() => expect(result.current.messages.at(-1)?.id).toBe('a-4'));
  });

  it('keeps loaded history and its cursor when a poll refreshes the thread', async () => {
    const { result } = await renderDms();
    await act(() => result.current.openConversation('a'));
    overrides['GET /conversations/a/messages?cursor=before-a-2'] = () =>
      ok({ items: [dm('a-1', 1)], nextCursor: 'before-a-1' });
    await act(() => result.current.loadEarlierMessages());

    latestSequence = 2;
    pages.a = {
      items: [dm('a-3', 3, { content: 'Edited' }), dm('a-4', 4)],
      nextCursor: 'before-a-3',
    };
    await poll();

    expect(result.current.messages.map((message) => message.content)).toEqual([
      'a-1',
      'a-2',
      'Edited',
      'a-4',
    ]);
    expect(result.current.messagesCursor).toBe('before-a-1');
  });

  it('starts again from the newest page when it no longer meets what is loaded', async () => {
    const { result } = await renderDms();
    await act(() => result.current.openConversation('a'));

    latestSequence = 60;
    pages.a = { items: [dm('a-8', 8), dm('a-9', 9)], nextCursor: 'before-a-8' };
    await poll();

    expect(result.current.messages.map((message) => message.id)).toEqual(['a-8', 'a-9']);
    expect(result.current.messagesCursor).toBe('before-a-8');
  });
});
