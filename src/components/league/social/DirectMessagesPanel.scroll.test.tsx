import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SocialMessage } from '@/types/social';

import DirectMessagesPanel from './DirectMessagesPanel';

const mocks = vi.hoisted(() => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: mocks.authenticatedFetch }));

const MESSAGE_PX = 100;
const VIEW_PX = 200;

function dm(minute: number, isOwn = false): SocialMessage {
  return {
    id: `m-${minute}`,
    leagueId: 'league-1',
    seasonId: 'season-1',
    type: 'member',
    content: `Message ${minute}`,
    author: isOwn
      ? { userId: 'user-1', displayName: 'Me', teamName: 'Dogs' }
      : { userId: 'user-2', displayName: 'Alex', teamName: 'Cats' },
    createdAt: new Date(Date.UTC(2026, 3, 10, 10, minute)).toISOString(),
    moderationStatus: 'active',
    isOwn,
  };
}

function ok(data: unknown): Response {
  return new Response(JSON.stringify({ success: true, data }), { status: 200 });
}

let latestSequence = 1;
let newestPage: SocialMessage[] = [];
let earlierCursor: string | null = null;

async function openThread(): Promise<HTMLElement> {
  render(
    <DirectMessagesPanel
      leagueId="league-1"
      currentUserId="user-1"
      canPublish
      canManage={false}
      mentionableMembers={[]}
      onReportMessage={vi.fn()}
      onReportCoach={vi.fn()}
      onBlockCoach={vi.fn()}
    />
  );
  fireEvent.click(await screen.findByRole('button', { name: /^Cats/ }));
  const newest = await screen.findByText(newestPage.at(-1)!.content);
  const scroller = newest.closest<HTMLElement>('.overflow-y-auto')!;
  await waitFor(() => expect(scroller.scrollTop).toBe(newestPage.length * MESSAGE_PX));
  return scroller;
}

function scrollTo(scroller: HTMLElement, top: number): void {
  scroller.scrollTop = top;
  fireEvent.scroll(scroller);
}

async function poll(): Promise<void> {
  latestSequence += 1;
  await act(() => vi.advanceTimersByTimeAsync(10_000));
}

describe('a direct message thread keeps the reader in place', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // jsdom does no layout, so each message counts as a fixed height.
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
      this: HTMLElement
    ) {
      return this.querySelectorAll('article').length * MESSAGE_PX;
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(VIEW_PX);
    latestSequence = 1;
    earlierCursor = null;
    newestPage = [dm(10), dm(11), dm(12), dm(13), dm(14, true)];
    mocks.authenticatedFetch.mockImplementation(async (url: string) => {
      if (url.endsWith('/conversations')) {
        return ok({
          leagueId: 'league-1',
          seasonId: 'season-1',
          latestSequence,
          conversations: [
            {
              kind: 'dm',
              id: 'a',
              otherCoach: { userId: 'user-2', displayName: 'Alex', teamName: 'Cats' },
              isFormerMember: false,
              lastMessage: null,
              unread: 0,
              latestSequence,
              latestActivityAt: null,
            },
          ],
        });
      }
      if (url.includes('cursor=')) return ok({ items: [dm(1), dm(2), dm(3)], nextCursor: null });
      if (url.endsWith('/messages')) return ok({ items: newestPage, nextCursor: earlierCursor });
      return ok({ conversationId: 'a', sequence: 1 });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('loads earlier messages near the start, and stays on the message being read', async () => {
    earlierCursor = 'earlier';
    const scroller = await openThread();
    scrollTo(scroller, 0);
    await screen.findByText('Message 1');
    await act(async () => {});

    expect(scroller.scrollTop).toBe(3 * MESSAGE_PX);
  });

  it('says why earlier messages did not load, beside the button that asks again', async () => {
    earlierCursor = 'earlier';
    await openThread();
    mocks.authenticatedFetch.mockRejectedValueOnce(new Error('You are offline.'));
    fireEvent.click(screen.getByRole('button', { name: 'Load earlier messages' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('You are offline.');
    expect(screen.getByRole('button', { name: 'Load earlier messages' })).toBeEnabled();
  });

  it('does not move when a poll finds nothing new under the coach’s own last message', async () => {
    const scroller = await openThread();
    scrollTo(scroller, 100);

    newestPage = [dm(10), dm(11), { ...dm(12), content: 'Edited' }, dm(13), dm(14, true)];
    await poll();

    expect(screen.getByText('Edited')).toBeInTheDocument();
    expect(scroller.scrollTop).toBe(100);
  });

  it('counts messages a poll brings in, and shows them on request', async () => {
    const scroller = await openThread();
    scrollTo(scroller, 0);

    newestPage = [...newestPage, dm(15), dm(16)];
    await poll();
    expect(scroller.scrollTop).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: /^2 new messages/ }));
    expect(scroller.scrollTop).toBe(7 * MESSAGE_PX);
    expect(screen.queryByRole('button', { name: /^\d+ new message/ })).not.toBeInTheDocument();
  });

  it('opens a thread again at its newest message', async () => {
    const scroller = await openThread();
    scrollTo(scroller, 0);
    newestPage = [...newestPage, dm(15)];
    await poll();
    expect(screen.getByRole('button', { name: /^1 new message/ })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Back to direct messages' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Cats/ }));
    const reopened = (await screen.findByText('Message 15')).closest('.overflow-y-auto')!;

    await waitFor(() => expect(reopened.scrollTop).toBe(6 * MESSAGE_PX));
    expect(screen.queryByRole('button', { name: /^\d+ new message/ })).not.toBeInTheDocument();
  });
});
