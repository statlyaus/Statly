import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WinsDeck } from '@/components/aflTradesHome/WinsDeck';
import type { WinsDeckCard, WinsDeckPoint } from '@/components/aflTradesHome/winsDeckModel';

/** The home page's deck of the biggest wins: it turns by itself until paused, and shows its values. */

const point = (
  reading: string,
  net: number,
  value: string,
  standing: WinsDeckPoint['standing']
): WinsDeckPoint => ({ mark: reading, reading, net, value, standing });

const card = (tradeId: string, clubName: string, points: WinsDeckPoint[]): WinsDeckCard => ({
  tradeId,
  href: `/afl/trades/${tradeId}`,
  clubName,
  net: points.at(-1)!.value,
  year: 2019,
  heading: `2019 trade with Sydney`,
  rows: [],
  points,
  scaleTop: 60.2,
  fromColour: '#000000',
  toColour: '#000000',
});

const cards = [
  card('one', 'St Kilda', [point('At the trade', 35.4, '+35.4', 'ahead')]),
  card('two', 'Geelong', [
    point('At the trade', 0, '0.0', 'level'),
    point('After 2020', -12.3, '−12.3', 'behind'),
    point('After 2021', 60.2, '+60.2', 'ahead'),
  ]),
  card('three', 'Carlton', [point('At the trade', 20, '+20.0', 'ahead')]),
];

let reduced = false;

beforeEach(() => {
  reduced = false;
  vi.useFakeTimers();
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('reduce') ? reduced : true,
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
    'requestAnimationFrame',
    vi.fn(() => 1)
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const shown = () =>
  screen
    .getAllByRole('button', { name: /^Show win/u })
    .findIndex((button) => button.getAttribute('aria-pressed') === 'true');

const turn = (times = 1) =>
  act(() => {
    vi.advanceTimersByTime(5200 * times);
  });

describe('the deck of the biggest wins', () => {
  it('turns every few seconds until paused, and stays paused until played again', () => {
    render(<WinsDeck cards={cards} />);
    expect(shown()).toBe(0);
    turn();
    expect(shown()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Pause the wins' }));
    turn(3);
    expect(shown()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Play the wins' }));
    expect(screen.getByRole('button', { name: 'Pause the wins' })).toBeInTheDocument();
    turn();
    expect(shown()).toBe(2);
  });

  it('pauses when someone picks a win', () => {
    render(<WinsDeck cards={cards} />);
    fireEvent.click(screen.getByRole('button', { name: 'Next win' }));
    expect(screen.getByRole('button', { name: 'Play the wins' })).toBeInTheDocument();
    turn(2);
    expect(shown()).toBe(1);
  });

  it('never turns with reduced motion, so it has nothing to pause', () => {
    reduced = true;
    render(<WinsDeck cards={cards} />);
    expect(screen.queryByRole('button', { name: /the wins$/u })).not.toBeInTheDocument();
    turn(2);
    expect(shown()).toBe(0);
  });

  it("shows the open card's values on request, behind seasons with their minus sign", () => {
    render(<WinsDeck cards={cards} />);
    const openValues = () => screen.getAllByRole('table').filter((table) => !table.closest('ol'));
    expect(openValues()).toHaveLength(1);
    expect(openValues()[0]).toHaveAccessibleName(/St Kilda/u);

    fireEvent.click(screen.getByRole('button', { name: 'Show win 2: 2019 Geelong' }));
    const [table] = openValues();
    expect(table).toHaveAccessibleName(/Geelong/u);
    const rows = within(table!)
      .getAllByRole('row')
      .slice(1)
      .map((row) => row.textContent);
    expect(rows).toEqual(['At the trade0.0', 'After 2020−12.3', 'After 2021+60.2']);
    // Every card carries its own copy for the stacked phone layout.
    expect(within(screen.getByRole('list')).getAllByRole('table')).toHaveLength(cards.length);
  });

  it('tells a screen reader what each band shows before its values', () => {
    render(<WinsDeck cards={cards} />);
    expect(
      screen.getByText(
        'The band shows Geelong’s net PAV from the 2019 trade: 0.0 at the trade, rising to +60.2 after 2021. ' +
          'Geelong were behind at the end of one season. At the trade 0.0, after 2020 −12.3, after 2021 +60.2.'
      )
    ).toHaveClass('sr-only');
  });
});
