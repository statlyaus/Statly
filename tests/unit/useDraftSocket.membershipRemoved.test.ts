// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useDraftSocket } from '@/contexts/draft/useDraftSocket';

type Handler = (...args: unknown[]) => void;

function fakeSocket() {
  const handlers = new Map<string, Set<Handler>>();
  const socket = {
    connected: true,
    on: vi.fn((event: string, handler: Handler) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)?.add(handler);
    }),
    off: vi.fn((event: string, handler: Handler) => {
      handlers.get(event)?.delete(handler);
    }),
    emit: vi.fn(),
    fire(event: string, ...args: unknown[]) {
      for (const handler of handlers.get(event) ?? []) handler(...args);
    },
  };
  return socket;
}

function renderDraftSocket(socket: ReturnType<typeof fakeSocket>) {
  const setStatus = vi.fn();
  const onMembershipRemoved = vi.fn();
  const hook = renderHook(() =>
    useDraftSocket({
      socket: socket as never,
      draftId: 'draft-1',
      onSnapshot: vi.fn(),
      onDelta: vi.fn(),
      onV2Commit: vi.fn(),
      setStatus,
      onReconnect: vi.fn(),
      onMembershipRemoved,
    })
  );
  return { hook, setStatus, onMembershipRemoved };
}

function joinRequests(socket: ReturnType<typeof fakeSocket>) {
  return socket.emit.mock.calls.filter(
    ([event]) => event === 'draft:join:v2' || event === 'draft:join'
  );
}

describe('useDraftSocket membership removal', () => {
  it('leaves the room, reports the removal and stops rejoining when this draft names the user removed', () => {
    const socket = fakeSocket();
    const { hook, setStatus, onMembershipRemoved } = renderDraftSocket(socket);
    expect(joinRequests(socket)).toHaveLength(1);

    act(() => {
      socket.fire('league:membership-removed', { leagueId: 'league-1', draftId: 'draft-1' });
    });

    expect(onMembershipRemoved).toHaveBeenCalledWith({ leagueId: 'league-1', draftId: 'draft-1' });
    expect(setStatus).toHaveBeenLastCalledWith('disconnected');
    expect(socket.emit).toHaveBeenCalledWith(
      'draft:leave:v2',
      expect.objectContaining({ draftId: 'draft-1' })
    );

    act(() => {
      socket.fire('connect');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(joinRequests(socket)).toHaveLength(1);

    const leavesBeforeUnmount = socket.emit.mock.calls.filter(([event]) =>
      String(event).startsWith('draft:leave')
    ).length;
    hook.unmount();
    expect(
      socket.emit.mock.calls.filter(([event]) => String(event).startsWith('draft:leave'))
    ).toHaveLength(leavesBeforeUnmount);
  });

  it('ignores a removal from another league draft', () => {
    const socket = fakeSocket();
    const { onMembershipRemoved } = renderDraftSocket(socket);

    act(() => {
      socket.fire('league:membership-removed', { leagueId: 'league-2', draftId: 'draft-2' });
      socket.fire('league:membership-removed', 'not an object');
    });

    expect(onMembershipRemoved).not.toHaveBeenCalled();
    act(() => {
      socket.fire('connect');
    });
    expect(joinRequests(socket)).toHaveLength(2);
  });
});
