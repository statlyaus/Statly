import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WinsDeck } from '@/components/aflTradesHome/WinsDeck';
import type { WinsDeckCard } from '@/components/aflTradesHome/winsDeckModel';

/**
 * The deal deck turns a card every few seconds on its own. Like a slideshow (Apple HIG, "Going full
 * screen"), it holds its place while nobody can see it, so people come back to the card they left.
 */

const TURN_MS = 5200;

const card = (tradeId: string, clubName: string): WinsDeckCard => ({
  tradeId,
  href: `/afl/trades/${tradeId}`,
  clubName,
  net: '+10.0',
  year: 2019,
  heading: `2019 trade ${tradeId}`,
  rows: [{ label: 'Player', value: '10.0', other: false }],
  points: [{ mark: 'Trade', reading: 'At the trade', net: 0, value: '0.0', standing: 'level' }],
  scaleTop: 10,
  fromColour: '#000000',
  toColour: '#ffffff',
});

const cards = [card('a', 'Adelaide'), card('b', 'Brisbane'), card('c', 'Carlton')];

let onScreen: (visible: boolean) => void = () => {};

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
}

const openClub = () =>
  screen.getAllByRole('button', { expanded: true }).map((button) => button.textContent);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      // Wide screen, motion allowed: the deck turns by itself.
      matches: query.includes('min-width'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  );
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        onScreen = (visible) =>
          callback(
            [{ isIntersecting: visible } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver
          );
      }
      observe() {}
      disconnect() {}
    }
  );
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1)
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  // jsdom has no canvas; the deck skips drawing without a context.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  setHidden(false);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the deal deck turning by itself', () => {
  it('turns to the next card while people can see it', () => {
    render(<WinsDeck cards={cards} />);
    expect(openClub().join()).toContain('Adelaide');

    act(() => vi.advanceTimersByTime(TURN_MS));
    expect(openClub().join()).toContain('Brisbane');
  });

  it('holds its card while the tab is hidden and carries on from it when people come back', () => {
    render(<WinsDeck cards={cards} />);
    act(() => setHidden(true));
    act(() => vi.advanceTimersByTime(TURN_MS * 2 + 2000));
    expect(openClub().join()).toContain('Adelaide');

    // Back mid-turn: the card gets a full turn on screen before the next one opens.
    act(() => setHidden(false));
    act(() => vi.advanceTimersByTime(TURN_MS - 100));
    expect(openClub().join()).toContain('Adelaide');
    act(() => vi.advanceTimersByTime(100));
    expect(openClub().join()).toContain('Brisbane');
  });

  it('holds its card while the deck is scrolled off screen', () => {
    render(<WinsDeck cards={cards} />);
    act(() => onScreen(false));
    act(() => vi.advanceTimersByTime(TURN_MS * 2 + 2000));
    expect(openClub().join()).toContain('Adelaide');

    act(() => onScreen(true));
    act(() => vi.advanceTimersByTime(TURN_MS - 100));
    expect(openClub().join()).toContain('Adelaide');
    act(() => vi.advanceTimersByTime(100));
    expect(openClub().join()).toContain('Brisbane');
  });
});
