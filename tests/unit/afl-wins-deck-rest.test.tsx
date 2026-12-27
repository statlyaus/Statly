import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WinsDeck } from '@/components/aflTradesHome/WinsDeck';
import type { WinsDeckCard } from '@/components/aflTradesHome/winsDeckModel';

/**
 * The deck moves by itself, so its pause button has to stop all of it (WCAG 2.2.2), the drifting lines
 * included. Paused and settled, it asks for no more frames until something about it changes.
 */

const card = (tradeId: string, clubName: string): WinsDeckCard => ({
  tradeId,
  href: `/afl/trades/${tradeId}`,
  clubName,
  net: '+10.0',
  year: 2019,
  heading: `2019 trade ${tradeId}`,
  rows: [],
  points: [
    { mark: 'Trade', reading: 'At the trade', net: 0, value: '0.0', standing: 'level' },
    { mark: '2020', reading: 'After 2020', net: 10, value: '+10.0', standing: 'ahead' },
  ],
  scaleTop: 10,
  fromColour: '#000000',
  toColour: '#ffffff',
});

const cards = [card('a', 'Adelaide'), card('b', 'Brisbane'), card('c', 'Carlton')];

/** Ten seconds of frames: far longer than the deck takes to settle. */
const LONG_ENOUGH = 600;

let frames: Map<number, FrameRequestCallback>;
let resized: () => void;
let listWidth: number;
/** Every y the charts' lines were drawn through, in order. */
let drawn: number[];

/** Runs up to `limit` frames, stopping early if the deck stops asking; returns how many ran. */
function runFrames(limit: number): number {
  let ran = 0;
  act(() => {
    while (ran < limit && frames.size > 0) {
      vi.advanceTimersByTime(16);
      const due = [...frames.values()];
      frames.clear();
      due.forEach((callback) => callback(performance.now()));
      ran += 1;
    }
  });
  return ran;
}

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const settle = () => expect(runFrames(LONG_ENOUGH)).toBeLessThan(LONG_ENOUGH);

/** jsdom has no PointerEvent, so a mouse event stands in for one. */
function moveMouseOver(element: HTMLElement, clientX: number) {
  const event = new MouseEvent('pointermove', { bubbles: true, clientX });
  fireEvent(element, Object.assign(event, { pointerType: 'mouse' }));
}

const rect = (width: number) => ({ left: 0, right: width, width }) as DOMRect;

beforeEach(() => {
  frames = new Map();
  resized = () => {};
  listWidth = 1012;
  drawn = [];
  vi.useFakeTimers();
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      // Wide screen, motion allowed.
      matches: query.includes('min-width'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  );
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      disconnect() {}
    }
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resized = callback;
      }
      observe() {}
      disconnect() {
        resized = () => {};
      }
    }
  );
  let id = 0;
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    id += 1;
    frames.set(id, callback);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (handle: number) => frames.delete(handle));
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => listWidth);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => rect(404));
  const context = new Proxy(
    {
      lineTo: (_: number, y: number) => drawn.push(y),
      measureText: () => ({ width: 40 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
    } as Record<string | symbol, unknown>,
    { get: (target, key) => target[key] ?? (() => {}) }
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as unknown as RenderingContext as never
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the deal deck at rest', () => {
  it('keeps drifting while it plays', () => {
    render(<WinsDeck cards={cards} />);
    expect(runFrames(60)).toBe(60);
    drawn = [];
    runFrames(1);
    const before = drawn;
    drawn = [];
    runFrames(1);
    expect(drawn).not.toEqual(before);
  });

  it('stops asking for frames once paused and settled, and starts again on play', () => {
    render(<WinsDeck cards={cards} />);
    runFrames(60);
    press('Pause the wins');
    settle();

    press('Play the wins');
    expect(runFrames(60)).toBe(60);
  });

  it('holds the lines still while it settles', () => {
    render(<WinsDeck cards={cards} />);
    runFrames(60);
    drawn = [];
    runFrames(1);
    const lastPlaying = drawn;
    press('Pause the wins');
    drawn = [];
    runFrames(1);
    expect(drawn).toEqual(lastPlaying);
  });

  it('glides to a chosen card and then rests on it', () => {
    render(<WinsDeck cards={cards} />);
    press('Pause the wins');
    settle();

    press('Next win');
    expect(runFrames(5)).toBe(5);
    settle();
    expect(screen.getAllByRole('listitem').map((item) => item.dataset.shown)).toEqual([
      'false',
      'true',
      'false',
    ]);
  });

  it('follows the pointer while it is on the deck and rests after it leaves', () => {
    render(<WinsDeck cards={cards} />);
    press('Pause the wins');
    settle();

    moveMouseOver(screen.getByRole('list'), 100);
    expect(runFrames(60)).toBe(60);
    fireEvent.pointerLeave(screen.getByRole('list'));
    // The reading has a season to slide back to, so it does not stop on the spot.
    expect(runFrames(5)).toBe(5);
    settle();
  });

  it('redraws at the new width when the deck is resized at rest', () => {
    render(<WinsDeck cards={cards} />);
    press('Pause the wins');
    settle();
    const list = screen.getByRole('list');
    const panelWidth = () => parseFloat(list.style.getPropertyValue('--panel'));
    const before = panelWidth();
    expect(before).toBeGreaterThan(0);

    listWidth = 800;
    act(() => resized());
    settle();
    expect(panelWidth()).toBeLessThan(before);
  });
});
