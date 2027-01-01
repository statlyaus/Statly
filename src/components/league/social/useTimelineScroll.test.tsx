import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SocialMessage } from '@/types/social';

import { useTimelineScroll } from './useTimelineScroll';

const ITEM_PX = 100;

function message(minute: number, isOwn = false): SocialMessage {
  return {
    id: `m-${minute}`,
    leagueId: 'league-1',
    seasonId: 'season-1',
    type: 'member',
    content: `Message ${minute}`,
    author: null,
    createdAt: new Date(Date.UTC(2026, 3, 10, 10, minute)).toISOString(),
    moderationStatus: 'active',
    isOwn,
  };
}

function Timeline({
  items,
  followOwn,
  loadingEarlier = false,
  onLatestVisibleChange,
  onReachStart,
}: {
  items: SocialMessage[];
  followOwn?: boolean;
  loadingEarlier?: boolean;
  onLatestVisibleChange?: (visible: boolean) => void;
  onReachStart?: () => void;
}) {
  const { scrollRef, onScroll, newCount, beforeLoadEarlier } = useTimelineScroll({
    items,
    visible: true,
    loadingEarlier,
    followOwn,
    onLatestVisibleChange,
    onReachStart,
  });
  return (
    <>
      <button type="button" onClick={beforeLoadEarlier}>
        Load earlier
      </button>
      <div ref={scrollRef} onScroll={onScroll} data-testid="scroller">
        {items.map((item) => (
          <article key={item.id}>{item.content}</article>
        ))}
      </div>
      <output>{newCount}</output>
    </>
  );
}

const start = [1, 2, 3, 4, 5].map((minute) => message(minute));

function renderReadingBack(followOwn?: boolean) {
  const view = render(<Timeline items={start} followOwn={followOwn} />);
  const scroller = screen.getByTestId('scroller');
  expect(scroller.scrollTop).toBe(5 * ITEM_PX);
  scroller.scrollTop = 0;
  fireEvent.scroll(scroller);
  return {
    scroller,
    show: (items: SocialMessage[], loadingEarlier = false) =>
      view.rerender(
        <Timeline items={items} followOwn={followOwn} loadingEarlier={loadingEarlier} />
      ),
  };
}

describe('useTimelineScroll', () => {
  beforeEach(() => {
    // jsdom does no layout, so each item counts as a fixed height.
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (
      this: HTMLElement
    ) {
      return this.querySelectorAll('article').length * ITEM_PX;
    });
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('goes to the end for the reader’s own new message only where asked to', () => {
    const chat = renderReadingBack(true);
    chat.show([...start, message(6, true)]);
    expect(chat.scroller.scrollTop).toBe(6 * ITEM_PX);
    expect(screen.getByRole('status')).toHaveTextContent('0');
  });

  it('counts the reader’s own new item like any other where not asked to', () => {
    const activity = renderReadingBack();
    activity.show([...start, message(6, true)]);
    expect(activity.scroller.scrollTop).toBe(0);
    expect(screen.getByRole('status')).toHaveTextContent('1');
  });

  it('counts nothing when the last message leaves, as when its coach is blocked', () => {
    const { scroller, show } = renderReadingBack(true);
    show(start.slice(0, 4));
    expect(scroller.scrollTop).toBe(0);
    expect(screen.getByRole('status')).toHaveTextContent('0');

    show([...start.slice(0, 4), message(6), message(7)]);
    expect(screen.getByRole('status')).toHaveTextContent('2');
  });

  it('counts only what is newer when a new page replaces the whole list', () => {
    const { show } = renderReadingBack();
    show([message(20), message(21), message(22)]);
    expect(screen.getByRole('status')).toHaveTextContent('3');
  });

  it('clears the count when the reader scrolls to the end', () => {
    const { scroller, show } = renderReadingBack();
    show([...start, message(6)]);
    expect(screen.getByRole('status')).toHaveTextContent('1');
    scroller.scrollTop = 400;
    fireEvent.scroll(scroller);
    expect(screen.getByRole('status')).toHaveTextContent('0');
  });

  it('keeps the place when a new message lands while an earlier page loads', () => {
    const { scroller, show } = renderReadingBack();
    fireEvent.click(screen.getByRole('button', { name: 'Load earlier' }));
    show(start, true);
    const withNew = [...start, message(6)];
    show(withNew, true);
    show([message(-2), message(-1), message(0), ...withNew]);
    expect(scroller.scrollTop).toBe(3 * ITEM_PX);
  });

  it.each([
    ['an earlier page lands', [message(0), ...start]],
    ['the earlier page fails', start],
    ['the list empties', []],
  ])('turns the browser’s own scroll anchoring back on once %s', (_when, items) => {
    const { scroller, show } = renderReadingBack();
    fireEvent.click(screen.getByRole('button', { name: 'Load earlier' }));
    show(start, true);
    expect(scroller.style.overflowAnchor).toBe('none');
    show(items, items.length === 0);
    expect(scroller.style.overflowAnchor).toBe('');
  });

  it('keeps a reader at the end there when the space changes, and leaves one reading back alone', () => {
    let resized = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      }
    );
    render(<Timeline items={start} />);
    const scroller = screen.getByTestId('scroller');
    // The keyboard opened: the list is shorter, but nothing scrolled it.
    scroller.scrollTop = 180;
    resized();
    expect(scroller.scrollTop).toBe(5 * ITEM_PX);

    // Editing a message: its box is what has to stay in view.
    const editor = scroller.appendChild(document.createElement('textarea'));
    editor.focus();
    scroller.scrollTop = 180;
    resized();
    expect(scroller.scrollTop).toBe(180);
    editor.remove();

    scroller.scrollTop = 100;
    fireEvent.scroll(scroller);
    resized();
    expect(scroller.scrollTop).toBe(100);
  });

  it('leaves a reader who scrolled up alone when their sent message is confirmed', () => {
    const chat = renderReadingBack(true);
    const sending = { ...message(6, true), id: 'unsent:key-1' };
    chat.show([...start, sending]);
    expect(chat.scroller.scrollTop).toBe(6 * ITEM_PX);
    chat.scroller.scrollTop = 0;
    fireEvent.scroll(chat.scroller);
    chat.show([...start, message(7, true)]);
    expect(chat.scroller.scrollTop).toBe(0);
    expect(screen.getByRole('status')).toHaveTextContent('0');
  });

  it('asks for the earlier page once as the reader nears the start', () => {
    const onReachStart = vi.fn();
    render(<Timeline items={start} onReachStart={onReachStart} />);
    const scroller = screen.getByTestId('scroller');
    for (const top of [450, 300, 100]) {
      scroller.scrollTop = top;
      fireEvent.scroll(scroller);
    }
    expect(onReachStart).toHaveBeenCalledTimes(1);
  });

  it('reports once, not again on every render of a caller that passes a new function', () => {
    const reported = vi.fn();
    const view = render(
      <Timeline items={start} onLatestVisibleChange={(visible) => reported(visible)} />
    );
    const callsOnOpen = reported.mock.calls.length;
    view.rerender(
      <Timeline items={start} onLatestVisibleChange={(visible) => reported(visible)} />
    );
    expect(reported).toHaveBeenCalledTimes(callsOnOpen);
  });
});
