import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SocialMessage } from '@/types/social';

import { useUnsentMessages, type UnsentMessage } from './useUnsentMessages';

const sentAt = (minute: number) => new Date(Date.UTC(2026, 3, 10, 10, minute)).toISOString();
const confirmed = (content: string, minute: number, isOwn = true): SocialMessage => ({
  id: `server-${minute}`,
  leagueId: 'league-1',
  seasonId: 'season-1',
  type: 'member',
  content,
  author: null,
  createdAt: sentAt(minute),
  moderationStatus: 'active',
  isOwn,
});

interface Props {
  storageKey: string;
  messages: SocialMessage[];
  send: (message: UnsentMessage) => Promise<SocialMessage | void>;
}
const start = (props: Partial<Props> = {}) => {
  const initialProps: Props = {
    storageKey: 'thread-a',
    messages: [],
    send: vi.fn().mockResolvedValue(undefined),
    ...props,
  };
  return {
    initialProps,
    ...renderHook((current: Props) => useUnsentMessages(current), { initialProps }),
  };
};
const shown = (view: ReturnType<typeof start>) =>
  view.result.current.timeline.map((message) => message.content);

describe('useUnsentMessages', () => {
  beforeEach(() => window.localStorage.clear());

  it('sends one at a time, in the order they were written', async () => {
    const finish: Array<() => void> = [];
    const send = vi.fn(() => new Promise<void>((resolve) => finish.push(resolve)));
    const view = start({ send });
    act(() => {
      view.result.current.add('one', 'key-1');
      view.result.current.add('two', 'key-2');
    });
    expect(shown(view)).toEqual(['one', 'two']);
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    await act(async () => finish[0]());
    expect(send).toHaveBeenCalledTimes(2);
    expect(shown(view)).toEqual(['two']);
  });

  it('sends the rest when one fails, and a changed message as a new one', async () => {
    const send = vi
      .fn<(message: UnsentMessage) => Promise<void>>()
      .mockRejectedValueOnce(new Error('Not allowed.'))
      .mockResolvedValue(undefined);
    const view = start({ send });
    await act(async () => {
      view.result.current.add('bad', 'key-1');
      view.result.current.add('good', 'key-2');
    });
    const [failed] = [...view.result.current.unsentById.values()];
    expect(failed).toMatchObject({ content: 'bad', status: 'failed', error: 'Not allowed.' });

    await act(async () => view.result.current.retry(failed, 'better'));
    expect(send.mock.lastCall?.[0]).toMatchObject({ content: 'better' });
    expect(send.mock.lastCall?.[0].key).not.toBe('key-1');
    expect(shown(view)).toEqual([]);
  });

  it('never shows a message in another conversation, or sends it there', async () => {
    const toA = vi.fn(() => new Promise<void>(() => {}));
    const toB = vi.fn().mockResolvedValue(undefined);
    const view = start({ send: toA });
    act(() => view.result.current.add('for A', 'key-1'));
    view.rerender({ ...view.initialProps, storageKey: 'thread-b', send: toB });
    expect(shown(view)).toEqual([]);
    view.rerender(view.initialProps);
    expect(shown(view)).toEqual(['for A']);
    await waitFor(() => expect(toA).toHaveBeenCalledTimes(1));
    expect(toB).not.toHaveBeenCalled();
  });

  it('keeps an unconfirmed message across a reload, with the same key', async () => {
    const first = start({ send: () => new Promise<void>(() => {}) });
    act(() => first.result.current.add('slow', 'key-1'));
    first.unmount();

    const again = start();
    const [left] = [...again.result.current.unsentById.values()];
    expect(left).toMatchObject({ key: 'key-1', content: 'slow', status: 'failed' });
    act(() => again.result.current.discard(left));
    again.unmount();
    expect(shown(start())).toEqual([]);
  });

  it('hides one being sent when its copy arrives first, and only its own answer removes it', async () => {
    const before = [confirmed('yes', 1), confirmed('hm', 2, false)];
    let fail: (error: Error) => void = () => {};
    const send = () => new Promise<void>((_resolve, reject) => (fail = reject));
    const view = start({ messages: before, send });
    await act(async () => view.result.current.add('yes', 'key-1'));
    expect(shown(view)).toEqual(['yes', 'hm', 'yes']);
    view.rerender({ ...view.initialProps, messages: [...before, confirmed('yes', 3, false)] });
    expect(shown(view)).toHaveLength(4);
    view.rerender({ ...view.initialProps, messages: [...before, confirmed('yes', 4)] });
    expect(shown(view)).toEqual(['yes', 'hm', 'yes']);

    await act(async () => fail(new Error('Refused.')));
    const [refused] = [...view.result.current.unsentById.values()];
    expect(refused).toMatchObject({ content: 'yes', status: 'failed', error: 'Refused.' });
  });

  it('never loses the second of two identical messages to the first one’s copy', async () => {
    const before = [confirmed('hm', 1, false)];
    const send = vi
      .fn<(message: UnsentMessage) => Promise<SocialMessage>>()
      .mockResolvedValueOnce(confirmed('ha', 2))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const view = start({ messages: before, send });
    act(() => {
      view.result.current.add('ha', 'key-1');
      view.result.current.add('ha', 'key-2');
    });
    view.rerender({ ...view.initialProps, messages: [...before, confirmed('ha', 2)] });
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect([...view.result.current.unsentById.values()]).toMatchObject([
        { key: 'key-2', status: 'failed', error: 'Check your connection.' },
      ])
    );
    // Its own copy turns up later: the answer was lost, not the message.
    view.rerender({
      ...view.initialProps,
      messages: [...before, confirmed('ha', 2), confirmed('ha', 3)],
    });
    expect(view.result.current.unsentById.size).toBe(0);
    expect(window.localStorage.getItem('thread-a')).toBeNull();
  });

  it('does not take older words for the copy of one written before the thread loaded', () => {
    const view = start({ send: () => new Promise<void>(() => {}) });
    act(() => view.result.current.add('yes', 'key-1'));
    view.rerender({ ...view.initialProps, messages: [confirmed('yes', 1)] });
    expect(shown(view)).toEqual(['yes', 'yes']);
  });
});
