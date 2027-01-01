import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import PlayerGrid, { type PlayerGridProps } from '@/components/draft/PlayerGrid';
import type { DraftPlayer } from '@/types/draft';

// Each row draws its club jumper once, so the clubs drawn are the rows that rendered.
const drawnClubs = vi.hoisted(() => [] as string[]);
vi.mock('@/components/ui/SketchClub', () => ({
  SketchClub: ({ club }: { club: string }) => {
    drawnClubs.push(club);
    return null;
  },
}));

const pool: DraftPlayer[] = Array.from({ length: 200 }, (_, index) => ({
  id: `player-${index}`,
  name: `Player ${String(index).padStart(3, '0')}`,
  position: 'MID',
  club: `Club ${index}`,
  isAvailable: true,
}));

const gridProps: PlayerGridProps = {
  players: pool,
  allPlayers: pool,
  totalPlayers: pool.length,
  selectedCategories: ['goals', 'tackles'],
  categoryDirections: {},
  selection: {
    canMakePick: true,
    queuedPlayerIds: [],
    watchedPlayerIds: [],
    isLoading: false,
  },
  filters: {
    searchQuery: '',
    onSearchChange: vi.fn(),
    positionFilter: 'ALL',
    onPositionFilterChange: vi.fn(),
    availablePositions: ['ALL', 'MID'],
    sortBy: 'statlyZ',
    onSortChange: vi.fn(),
  },
  actions: { onPlayerSelect: vi.fn(), onToggleQueue: vi.fn(), onToggleWatchlist: vi.fn() },
};

const queueButton = (name: string) =>
  screen
    .getByRole('button', { name: `Select ${name}` })
    .closest('tr')!
    .querySelector<HTMLButtonElement>('[data-row-slot="queue"]')!;

describe('PlayerGrid row renders', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });
  beforeEach(() => {
    drawnClubs.length = 0;
  });

  it('draws only the rows that scroll into view', () => {
    const frames: FrameRequestCallback[] = [];
    const requestFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => frames.push(callback));
    render(<PlayerGrid {...gridProps} />);
    const firstDrawn = new Set(drawnClubs);
    drawnClubs.length = 0;

    const scroller = screen.getByRole('table').parentElement as HTMLDivElement;
    scroller.scrollTop = 1200;
    fireEvent.scroll(scroller);
    act(() => frames.splice(0).forEach((frame) => frame(0)));
    requestFrame.mockRestore();

    expect(drawnClubs.length).toBeGreaterThan(0);
    expect(drawnClubs.filter((club) => firstDrawn.has(club))).toEqual([]);
  });

  it('leaves unchanged rows alone when the room renders again, and still shows a queue change', () => {
    const { rerender } = render(<PlayerGrid {...gridProps} />);
    drawnClubs.length = 0;

    rerender(
      <PlayerGrid
        {...gridProps}
        selection={{ ...gridProps.selection }}
        filters={{ ...gridProps.filters }}
        actions={{ ...gridProps.actions }}
      />
    );
    expect(drawnClubs).toEqual([]);

    rerender(
      <PlayerGrid
        {...gridProps}
        selection={{ ...gridProps.selection, queuedPlayerIds: ['player-1'] }}
      />
    );
    expect(drawnClubs).toContain('Club 1');
  });

  it('still moves between rows with the arrow keys after a search leaves the rows in place', () => {
    const { rerender } = render(<PlayerGrid {...gridProps} />);
    rerender(
      <PlayerGrid {...gridProps} filters={{ ...gridProps.filters, searchQuery: 'player' }} />
    );

    const from = queueButton('Player 000');
    act(() => from.focus());
    fireEvent.keyDown(from, { key: 'ArrowDown' });

    expect(document.activeElement).toBe(queueButton('Player 001'));
  });

  describe('scrolling', () => {
    const frames: FrameRequestCallback[] = [];
    const drawFrame = () => act(() => frames.splice(0).forEach((frame) => frame(0)));
    const scrollTo = vi.fn(function (this: Element, options: ScrollToOptions) {
      this.scrollTop = options.top ?? 0;
      fireEvent.scroll(this);
    });

    beforeEach(() => {
      scrollTo.mockClear();
      Element.prototype.scrollTo = scrollTo as unknown as typeof Element.prototype.scrollTo;
      frames.length = 0;
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) =>
        frames.push(callback)
      );
    });
    afterEach(() => {
      vi.restoreAllMocks();
      Reflect.deleteProperty(Element.prototype, 'scrollTo');
    });

    // Moving the list between mouse down and mouse up puts another row under the pointer, so the
    // browser never fires the click.
    it('does not move the list when a press on a button focuses its row', () => {
      render(<PlayerGrid {...gridProps} />);
      scrollTo.mockClear();

      act(() => queueButton('Player 010').focus());

      expect(scrollTo).not.toHaveBeenCalled();
    });

    it('scrolls to the row the arrow keys reach', () => {
      render(<PlayerGrid {...gridProps} />);
      const from = queueButton('Player 010');
      act(() => from.focus());
      scrollTo.mockClear();

      fireEvent.keyDown(from, { key: 'ArrowDown' });

      expect(scrollTo).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(queueButton('Player 011'));
    });

    it('keeps focus on the same button when End and Home reach a row that was not drawn', () => {
      render(<PlayerGrid {...gridProps} />);
      const last = `Player ${String(gridProps.players.length - 1).padStart(3, '0')}`;
      expect(screen.queryByRole('button', { name: `Select ${last}` })).toBeNull();
      act(() => queueButton('Player 000').focus());

      fireEvent.keyDown(document.activeElement!, { key: 'End' });
      drawFrame();
      expect(document.activeElement).toBe(queueButton(last));

      fireEvent.keyDown(document.activeElement!, { key: 'Home' });
      drawFrame();
      expect(document.activeElement).toBe(queueButton('Player 000'));
    });
  });
});
