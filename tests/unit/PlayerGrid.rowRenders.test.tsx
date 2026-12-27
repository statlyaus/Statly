import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import PlayerGrid, { type PlayerGridProps } from '@/components/draft/PlayerGrid';
import type { DraftPlayer } from '@/types/draft';

// Each row draws its club square once, so the clubs drawn are the rows that rendered.
const drawnClubs = vi.hoisted(() => [] as string[]);
vi.mock('@/components/ui/ClubSquare', () => ({
  ClubSquare: ({ club }: { club: string }) => {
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
  actions: { onPlayerSelect: vi.fn(), onAddToQueue: vi.fn(), onToggleWatchlist: vi.fn() },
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
});
