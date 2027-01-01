import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useState } from 'react';
import type React from 'react';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import PlayerGrid from '@/components/draft/PlayerGrid';
import type { DraftPlayer } from '@/types/draft';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

vi.mock('next/image', () => ({
  default: ({
    alt = '',
    unoptimized: _unoptimized,
    ...props
  }: React.ImgHTMLAttributes<HTMLImageElement> & { unoptimized?: boolean }) => (
    <img alt={alt} {...props} />
  ),
}));

const players: DraftPlayer[] = [
  {
    id: 'player-1',
    name: 'Marcus Bontempelli',
    position: 'MID',
    club: 'Western Bulldogs',
    avgPoints: 108.4,
    statlyZScore: 3.42,
    statlyZBreakdown: [
      { category: 'goals', value: 1.1, zScore: 0.4 },
      { category: 'tackles', value: 5.8, zScore: 1.2 },
    ],
    adp: 3,
    isAvailable: true,
    gamesPlayed: 21,
    stats: {
      goals: 1.1,
      tackles: 5.8,
      inside50s: 4.2,
      intercepts: 3.1,
      contestedMarks: 0.8,
      rebound50s: 1.4,
      contestedPossessions: 13.6,
      effectiveDisposals: 18.9,
      scoreInvolvements: 7.4,
    },
  },
];

function buildPlayer(index: number): DraftPlayer {
  return {
    ...players[0],
    id: `player-${index}`,
    name: `Player ${String(index).padStart(3, '0')}`,
    statlyZScore: 500 - index,
  };
}

const defaultProps = {
  players,
  totalPlayers: players.length,
  selectedCategories: [...REAL_DATA_NINE_CATEGORY_PRESET],
  selection: {
    canMakePick: true,
    queuedPlayerIds: [] as string[],
    watchedPlayerIds: [] as string[],
    isLoading: false,
  },
  filters: {
    searchQuery: '',
    onSearchChange: vi.fn(),
    positionFilter: 'ALL',
    onPositionFilterChange: vi.fn(),
    availablePositions: ['ALL', 'MID'],
    sortBy: 'adp' as const,
    onSortChange: vi.fn(),
  },
  actions: {
    onPlayerSelect: vi.fn(),
    onToggleQueue: vi.fn(),
    onToggleWatchlist: vi.fn(),
  },
};

describe('PlayerGrid accessibility', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('does not offer a player who fits no open spot, from the button or a click on the row', () => {
    render(
      <PlayerGrid
        {...defaultProps}
        players={[...players, { ...buildPlayer(2), position: 'RUC' }]}
        selection={{ ...defaultProps.selection, hasSpot: (player) => player.position !== 'RUC' }}
      />
    );

    expect(screen.getByRole('button', { name: 'No spot for Player 002' })).toBeDisabled();
    fireEvent.click(screen.getByRole('row', { name: /player 002/i }));
    expect(screen.queryByRole('button', { name: /confirm pick/i })).toBeNull();
    fireEvent.click(screen.getByRole('row', { name: /marcus bontempelli/i }));
    expect(
      screen.getByRole('button', { name: 'Confirm pick: Marcus Bontempelli' })
    ).toBeInTheDocument();
  });

  it('renders the player list as a native table with accessible actions', async () => {
    const onPlayerSelect = vi.fn();
    const onToggleQueue = vi.fn();

    render(
      <PlayerGrid
        {...defaultProps}
        actions={{ ...defaultProps.actions, onPlayerSelect, onToggleQueue }}
      />
    );

    const table = screen.getByRole('table', { name: /available draft players/i });
    expect(table).toBeInTheDocument();

    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((header) => header.textContent)
    ).toEqual([
      'Player',
      'Statly Z',
      'GP',
      'League stats',
      'Actions',
      'G',
      'SI',
      'MG',
      'CP',
      'CL',
      'T',
      'ITC',
      'CM',
      'DE%',
    ]);

    const playerRow = within(table).getByRole('row', { name: /marcus bontempelli/i });
    expect(within(playerRow).getByText('3.42')).toBeInTheDocument();
    const statlyZSort = screen.getByRole('button', { name: 'Statly Z, sort by Statly Z' });
    const statlyZInfo = screen.getByRole('button', { name: 'About Statly Z' });
    expect(statlyZSort).not.toHaveAttribute('title');

    fireEvent.click(statlyZInfo);
    const statlyZDialog = await screen.findByRole('dialog', { name: 'About Statly Z' });
    expect(statlyZDialog).toHaveTextContent(
      "Statly Z combines a player's results across your league's scoring categories. Higher is better."
    );
    expect(within(statlyZDialog).getByRole('link', { name: 'How Statly Z works' })).toHaveAttribute(
      'href',
      '/help#draft'
    );
    expect(statlyZSort).not.toHaveAttribute('aria-describedby');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'About Statly Z' })).not.toBeInTheDocument();
    expect(statlyZInfo).toHaveFocus();

    fireEvent.click(statlyZSort);
    expect(defaultProps.filters.onSortChange).toHaveBeenCalledWith('statlyZ');
    fireEvent.click(screen.getByRole('button', { name: 'G, sort by goals' }));
    expect(defaultProps.filters.onSortChange).toHaveBeenCalledWith('category:goals');
    expect(within(playerRow).getByRole('cell', { name: 'Goals: 1.1' })).toBeInTheDocument();
    expect(within(playerRow).getByRole('cell', { name: 'Tackles: 5.8' })).toBeInTheDocument();
    expect(
      within(playerRow).getByRole('cell', { name: 'Score Involvements: 7.4' })
    ).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Sort by Statly Z' })).toBeInTheDocument();
    expect(screen.queryByText('Fantasy avg')).not.toBeInTheDocument();
    expect(screen.queryByText('Fantasy average')).not.toBeInTheDocument();
    expect(screen.queryByText(/\+\d+ more/)).not.toBeInTheDocument();
    const clubJumper = playerRow.querySelector('svg[data-illustration]');
    expect(clubJumper).toBeInTheDocument();
    expect(within(playerRow).getByText('WBD')).toBeInTheDocument();

    fireEvent.click(within(playerRow).getByRole('button', { name: 'Select Marcus Bontempelli' }));
    expect(onPlayerSelect).not.toHaveBeenCalled();
    expect(playerRow).toHaveAttribute('data-selected', 'true');

    fireEvent.click(screen.getByRole('button', { name: 'Queue Marcus Bontempelli' }));
    expect(onToggleQueue).toHaveBeenCalledWith(players[0]);

    // Enter on the focused Confirm button must reach the button, not re-arm the row.
    const confirmButton = screen.getByRole('button', { name: /confirm pick: marcus bontempelli/i });
    expect(fireEvent.keyDown(confirmButton, { key: 'Enter' })).toBe(true);
    expect(fireEvent.keyDown(confirmButton, { key: ' ' })).toBe(true);

    fireEvent.click(confirmButton);
    expect(onPlayerSelect).toHaveBeenCalledWith(players[0]);
    expect(onPlayerSelect).toHaveBeenCalledTimes(1);
  });

  it('never drafts on a row click; the pick needs an explicit confirm', () => {
    const onPlayerSelect = vi.fn();
    render(<PlayerGrid {...defaultProps} actions={{ ...defaultProps.actions, onPlayerSelect }} />);

    const table = screen.getByRole('table', { name: /available draft players/i });
    const playerRow = within(table).getByRole('row', { name: /marcus bontempelli/i });

    fireEvent.click(playerRow);
    expect(onPlayerSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /confirm pick: marcus bontempelli/i })).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: /cancel pick: marcus bontempelli/i }));
    expect(
      screen.queryByRole('button', { name: /confirm pick: marcus bontempelli/i })
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /select marcus bontempelli/i }));
    fireEvent.keyDown(playerRow, { key: 'Escape' });
    expect(
      screen.queryByRole('button', { name: /confirm pick: marcus bontempelli/i })
    ).not.toBeInTheDocument();
    expect(onPlayerSelect).not.toHaveBeenCalled();
  });

  it('only highlights a player while the manager is not on the clock', () => {
    const onPlayerSelect = vi.fn();
    render(
      <PlayerGrid
        {...defaultProps}
        selection={{ ...defaultProps.selection, canMakePick: false }}
        actions={{ ...defaultProps.actions, onPlayerSelect }}
      />
    );

    const table = screen.getByRole('table', { name: /available draft players/i });
    const playerRow = within(table).getByRole('row', { name: /marcus bontempelli/i });
    fireEvent.click(playerRow);

    expect(playerRow).toHaveAttribute('data-selected', 'true');
    expect(
      screen.queryByRole('button', { name: /confirm pick: marcus bontempelli/i })
    ).not.toBeInTheDocument();
    expect(onPlayerSelect).not.toHaveBeenCalled();
  });

  it('submits one selection while a pick is already processing', async () => {
    let resolvePick: (() => void) | undefined;
    const onPlayerSelect = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolvePick = resolve;
        })
    );

    render(<PlayerGrid {...defaultProps} actions={{ ...defaultProps.actions, onPlayerSelect }} />);

    const selectButton = screen.getByRole('button', { name: /select marcus bontempelli/i });

    fireEvent.click(selectButton);
    expect(onPlayerSelect).not.toHaveBeenCalled();
    expect(selectButton).toHaveAccessibleName(/confirm pick: marcus bontempelli/i);

    fireEvent.click(selectButton);
    fireEvent.click(selectButton);

    expect(onPlayerSelect).toHaveBeenCalledTimes(1);
    expect(selectButton).toBeDisabled();
    expect(selectButton).toHaveTextContent('Selecting');

    resolvePick?.();

    await waitFor(() => {
      expect(selectButton).not.toBeDisabled();
    });
  });

  it('drafts from the player card in two presses, even a player the filters hide', () => {
    const onPlayerSelect = vi.fn();
    const hidden = buildPlayer(2);
    render(
      <PlayerGrid
        {...defaultProps}
        allPlayers={[...players, hidden]}
        inspectedPlayerId="player-2"
        onInspectedPlayerIdChange={vi.fn()}
        actions={{ ...defaultProps.actions, onPlayerSelect }}
      />
    );

    const card = within(screen.getByRole('dialog', { name: 'Player 002' }));
    fireEvent.click(card.getByRole('button', { name: 'Draft Player 002' }));
    expect(onPlayerSelect).not.toHaveBeenCalled();
    fireEvent.click(card.getByRole('button', { name: 'Confirm pick: Player 002' }));
    expect(onPlayerSelect).toHaveBeenCalledWith(hidden);
  });

  it('drafts from the comparison in two presses, which closes it', () => {
    const onPlayerSelect = vi.fn();
    const pair = [players[0], buildPlayer(2)];
    const { rerender } = render(
      <PlayerGrid
        {...defaultProps}
        players={pair}
        comparedPlayerIds={pair.map(({ id }) => id)}
        actions={{ ...defaultProps.actions, onPlayerSelect }}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Compare 2 players' }));
    const comparison = within(screen.getByRole('dialog'));
    fireEvent.click(comparison.getByRole('button', { name: 'Draft Player 002' }));
    expect(onPlayerSelect).not.toHaveBeenCalled();
    fireEvent.click(comparison.getByRole('button', { name: 'Confirm pick: Player 002' }));
    expect(onPlayerSelect).toHaveBeenCalledWith(pair[1]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    rerender(
      <PlayerGrid
        {...defaultProps}
        players={pair}
        comparedPlayerIds={pair.map(({ id }) => id)}
        selection={{ ...defaultProps.selection, canMakePick: false }}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Compare 2 players' }));
    expect(screen.queryByRole('button', { name: 'Draft Player 002' })).not.toBeInTheDocument();
  });

  it('takes a queued player back off the queue from the same button', () => {
    const onToggleQueue = vi.fn();
    render(
      <PlayerGrid
        {...defaultProps}
        selection={{ ...defaultProps.selection, queuedPlayerIds: ['player-1'] }}
        actions={{ ...defaultProps.actions, onToggleQueue }}
      />
    );

    const queue = screen.getByRole('button', { name: 'Queue Marcus Bontempelli' });
    expect(queue).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(queue);
    expect(onToggleQueue).toHaveBeenCalledWith(players[0]);
  });

  it('keeps unrelated watchlist buttons available while one player is pending', () => {
    const twoPlayers = [players[0], { ...players[0], id: 'player-2', name: 'Adam Treloar' }];

    render(
      <PlayerGrid
        {...defaultProps}
        players={twoPlayers}
        totalPlayers={twoPlayers.length}
        selection={{ ...defaultProps.selection, pendingWatchlistPlayerIds: ['player-1'] }}
      />
    );

    // Still focusable: a disabled button would drop the keyboard's place in the list.
    expect(screen.getByRole('button', { name: 'Watch Marcus Bontempelli' })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Watch Adam Treloar' })).not.toBeDisabled();
  });

  it('windows large draft player pools while preserving their semantic row count', () => {
    const largePool = Array.from({ length: 320 }, (_, index) => buildPlayer(index + 1));

    render(
      <PlayerGrid
        {...defaultProps}
        players={largePool}
        totalPlayers={largePool.length}
        selectedCategories={['goals', 'tackles']}
      />
    );

    expect(screen.getByText('Showing 320 of 320 players')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /select player 001/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /select player 320/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole('row').length).toBeLessThan(80);
    expect(screen.getByRole('table', { name: /available draft players/i })).toHaveAttribute(
      'aria-rowcount',
      '322'
    );
  });

  it('uses measured dimensions and coalesces rapid virtualized scrolling', async () => {
    const originalClientHeight = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'clientHeight'
    );
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
      configurable: true,
      get: () => 384,
    });
    const rowMeasurement = vi
      .spyOn(HTMLTableRowElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ height: 96 } as DOMRect);
    let scheduledFrame: FrameRequestCallback | undefined;
    const requestFrame = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback) => {
        scheduledFrame = callback;
        return 1;
      });
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class ResizeObserverMock {
        observe = observe;
        disconnect = disconnect;
      }
    );
    const largePool = Array.from({ length: 320 }, (_, index) => buildPlayer(index + 1));
    const { unmount } = render(
      <PlayerGrid
        {...defaultProps}
        players={largePool}
        totalPlayers={largePool.length}
        selectedCategories={['goals', 'tackles']}
      />
    );

    try {
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /select player 016/i })).toBeInTheDocument();
        expect(
          screen.queryByRole('button', { name: /select player 017/i })
        ).not.toBeInTheDocument();
      });

      const scrollContainer = screen.getByRole('table', {
        name: /available draft players/i,
      }).parentElement as HTMLDivElement;
      Object.defineProperty(scrollContainer, 'scrollTop', {
        configurable: true,
        writable: true,
        value: 960,
      });
      fireEvent.scroll(scrollContainer);
      scrollContainer.scrollTop = 1920;
      fireEvent.scroll(scrollContainer);

      expect(requestFrame).toHaveBeenCalledTimes(1);
      act(() => scheduledFrame?.(0));

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /select player 015/i })).toBeInTheDocument();
        expect(
          screen.queryByRole('button', { name: /select player 001/i })
        ).not.toBeInTheDocument();
      });
      expect(observe).toHaveBeenCalledTimes(1);
      expect(disconnect).not.toHaveBeenCalled();
      expect(
        scrollContainer.querySelector<HTMLTableCellElement>('tbody > tr[role="presentation"] > td')
      ).toHaveStyle({ height: '1344px' });
    } finally {
      unmount();
      expect(disconnect).toHaveBeenCalledTimes(1);
      vi.unstubAllGlobals();
      requestFrame.mockRestore();
      rowMeasurement.mockRestore();
      if (originalClientHeight) {
        Object.defineProperty(HTMLElement.prototype, 'clientHeight', originalClientHeight);
      } else {
        delete (HTMLElement.prototype as { clientHeight?: number }).clientHeight;
      }
    }
  });

  it('announces a LOW_WINS category sort as ascending, best first', () => {
    render(
      <PlayerGrid
        {...defaultProps}
        filters={{ ...defaultProps.filters, sortBy: 'category:tackles' }}
        categoryDirections={{ goals: 'HIGH_WINS', tackles: 'LOW_WINS' }}
      />
    );

    expect(screen.getByRole('columnheader', { name: 'Tackles' })).toHaveAttribute(
      'aria-sort',
      'ascending'
    );
    expect(screen.getByRole('columnheader', { name: 'Goals' })).not.toHaveAttribute('aria-sort');
  });

  it('keeps Select on screen at phone width by pinning the actions column', () => {
    const source = [
      'src/components/draft/PlayerGrid.tsx',
      'src/components/draft/PlayerGridTable.tsx',
      'src/components/draft/playerGridLayout.ts',
      'src/components/draft/PlayerGridRow.tsx',
    ]
      .map((file) => readFileSync(join(process.cwd(), file), 'utf8'))
      .join('\n');

    expect(source).toContain('const MOBILE_PLAYER_COLUMN_WIDTH = 136');
    expect(source).toContain('const MOBILE_ACTIONS_COLUMN_WIDTH = 200');
    expect(source).toContain('w-[var(--draft-player-col)] sm:w-[var(--draft-player-col-sm)]');
    expect(source).toContain('w-[var(--draft-actions-col)] sm:w-[var(--draft-actions-col-sm)]');
    expect(source).toContain('sticky right-0 z-[1] bg-card');
    expect(source).toContain('sticky right-0 z-20 bg-muted');
    expect(source).toContain('grid grid-cols-[44px_44px_1fr] items-center gap-2 sm:grid-cols-3');
  });

  it('keeps Watch and Queue named when their labels are hidden at phone width', () => {
    render(<PlayerGrid {...defaultProps} />);

    const row = screen
      .getAllByRole('row')
      .find((r) => within(r).queryByText('Marcus Bontempelli'))!;
    expect(within(row).getByRole('button', { name: 'Watch Marcus Bontempelli' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(within(row).getByRole('button', { name: 'Queue Marcus Bontempelli' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect(within(row).getByText('Watch')).toHaveClass('sr-only', 'sm:not-sr-only');
  });

  it('keeps rows out of the tab order and moves between rows from their buttons', () => {
    const twoPlayers = [buildPlayer(1), buildPlayer(2)];
    render(<PlayerGrid {...defaultProps} players={twoPlayers} totalPlayers={2} />);

    const playerRows = screen
      .getAllByRole('row')
      .filter((r) => r.getAttribute('data-player-row') === 'true');
    expect(playerRows.length).toBeGreaterThanOrEqual(2);
    // The row is not a control around its buttons (Apple, Lockups: one target).
    for (const row of playerRows) expect(row).not.toHaveAttribute('tabindex');

    const firstQueue = playerRows[0].querySelector<HTMLButtonElement>('[data-row-slot="queue"]')!;
    act(() => {
      firstQueue.focus();
    });
    fireEvent.keyDown(firstQueue, { key: 'ArrowDown' });

    expect(document.activeElement).toBe(playerRows[1].querySelector('[data-row-slot="queue"]'));
  });

  it('keeps the draft player table aligned to semantic tokens with square panels', () => {
    const source = [
      'src/components/draft/PlayerGrid.tsx',
      'src/components/draft/PlayerGridTable.tsx',
      'src/components/draft/playerGridLayout.ts',
      'src/components/draft/PlayerGridRow.tsx',
      'src/components/draft/PlayerGridControls.tsx',
    ]
      .map((file) => readFileSync(join(process.cwd(), file), 'utf8'))
      .join('\n');

    expect(source).toContain('border border-border bg-card text-card-foreground');
    expect(source).toContain('bg-card');
    expect(source).toContain('text-muted-foreground');
    expect(source).toContain('focusOutline');
    expect(source).toContain('const PLAYER_COLUMN_WIDTH = 340');
    expect(source).toContain('const Z_SCORE_COLUMN_WIDTH = 144');
    expect(source).toContain('const STAT_COLUMN_WIDTH = 88');
    expect(source).toContain('const ACTIONS_COLUMN_WIDTH = 236');
    expect(source).toContain('className?: string;');
    expect(source).toContain(
      'flex h-full min-h-0 flex-col overflow-hidden border border-border bg-card text-card-foreground'
    );
    // The list has its own height; tests/e2e/league-player-research.test.ts checks it stays visible.
    expect(source).toContain('min-h-[max(24rem,65dvh)]');
    expect(source).toContain(
      'className="h-full scroll-pt-20 overflow-auto bg-card [scrollbar-gutter:stable]"'
    );
    expect(source).toContain('sticky left-0 z-20 bg-muted');
    expect(source).toContain('sticky left-0 z-[1] bg-card');
    expect(source).toContain("onClick={() => onSortChange('statlyZ')}");
    expect(source).toContain('onClick={() => onSortChange(getCategorySortKey(category))}');
    expect(source).not.toContain('className="max-h-[680px] overflow-auto"');
    expect(source).toContain('grid grid-cols-[44px_44px_1fr] items-center gap-2 sm:grid-cols-3');
    expect(source).toContain('min-h-11 w-full gap-1 px-1.5 text-xs');
    expect(source).toContain('inline-flex min-w-12 justify-end tabular-nums');
    expect(source).not.toContain('font-mono');
    expect(source).not.toMatch(/\btracking-\[-/);
    expect(source).not.toContain('motion.tr');
    expect(source).not.toContain("from 'framer-motion'");
    expect(source).not.toContain('flex flex-wrap items-center justify-center gap-2');
    expect(source).not.toContain('items-center justify-end gap-2');
    expect(source).not.toMatch(/\brounded-(xl|2xl|3xl)\b/);
    expect(source).not.toMatch(/\bbg-(gray|blue|slate|white|black|red|orange|yellow)-/);
    expect(source).not.toMatch(/\btext-(gray|blue|slate|white|black|red|orange|yellow)-/);
    expect(source).not.toMatch(/\bborder-(gray|blue|slate|red|orange|yellow)-/);
  });

  it('keeps search and filters mounted when no players match, reverses sort on second click, and opens the 3-year research drawer', () => {
    const multiYearPlayer: DraftPlayer = {
      ...players[0],
      id: 'daicos',
      name: 'Nick Daicos',
      club: 'Collingwood',
      position: 'DEF/MID',
      previousPosition: 'MID',
      statsSeason: 2026,
      seasonTotals: {
        goals: 22,
        tackles: 99,
      },
      recentSeasons: [
        {
          season: 2026,
          club: 'Collingwood',
          gamesPlayed: 22,
          stats: { goals: 1.0, tackles: 4.5 },
          seasonTotals: { goals: 22, tackles: 99 },
          statlyZScore: 4.2,
          statlyZBreakdown: [
            { category: 'goals', value: 1.0, zScore: 1.2 },
            { category: 'tackles', value: 4.5, zScore: 3.0 },
          ],
          statlyZMissingCategories: [],
        },
        {
          season: 2025,
          club: 'Collingwood',
          gamesPlayed: 23,
          stats: { goals: 0.9, tackles: 4.0 },
          seasonTotals: { goals: 21, tackles: 92 },
          statlyZScore: 3.1,
          statlyZBreakdown: [
            { category: 'goals', value: 0.9, zScore: 0.9 },
            { category: 'tackles', value: 4.0, zScore: 2.2 },
          ],
          statlyZMissingCategories: [],
        },
        {
          season: 2024,
          club: 'Collingwood',
          gamesPlayed: 23,
          stats: { goals: 0.8, tackles: 3.8 },
          seasonTotals: { goals: 18, tackles: 87 },
          statlyZScore: 2.4,
          statlyZBreakdown: [
            { category: 'goals', value: 0.8, zScore: 0.6 },
            { category: 'tackles', value: 3.8, zScore: 1.8 },
          ],
          statlyZMissingCategories: [],
        },
      ],
    };

    const { rerender } = render(
      <PlayerGrid
        {...defaultProps}
        players={[multiYearPlayer]}
        allPlayers={[multiYearPlayer]}
        totalPlayers={1}
        selectedCategories={['goals', 'tackles']}
        filters={{
          ...defaultProps.filters,
          sortBy: 'statlyZ',
          statSeason: 2026,
          statSeasons: [2026, 2025, 2024],
          onStatSeasonChange: vi.fn(),
        }}
      />
    );

    //Position change badge, YoY trend, and WCAG 2.5.3 Label-in-Name punt controls appear
    expect(screen.getByText('Was MID')).toBeInTheDocument();
    expect(screen.getByText('+1.10 YoY')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'G, punt goals' })).toHaveTextContent('G');

    // Second press on the active Statly Z column reverses aria-sort
    const statlyZHeader = screen.getByRole('columnheader', { name: /statly z/i });
    expect(statlyZHeader).toHaveAttribute('aria-sort', 'descending');
    fireEvent.click(screen.getByRole('button', { name: 'Statly Z, sort by Statly Z' }));
    expect(statlyZHeader).toHaveAttribute('aria-sort', 'ascending');

    // Toggle to Season totals
    fireEvent.click(screen.getByRole('button', { name: 'Season totals' }));
    expect(screen.getByRole('cell', { name: 'Goals: 22' })).toBeInTheDocument();

    // Switch season chip to last year (2025) and verify instant projection
    fireEvent.click(screen.getByRole('button', { name: /2025/i }));
    expect(screen.getByRole('cell', { name: 'Goals: 21' })).toBeInTheDocument();

    // Open the 3-year player research drawer
    fireEvent.click(screen.getByRole('button', { name: 'Nick Daicos, view multi-year stats' }));
    const drawer = screen.getByRole('dialog', { name: 'Nick Daicos' });
    expect(within(drawer).getByText('Multi-year comparison')).toBeInTheDocument();
    expect(within(drawer).getByText(/Position change: MID → DEF\/MID/)).toBeInTheDocument();
    expect(within(drawer).getByText('2024')).toBeInTheDocument();
    fireEvent.click(
      within(drawer).getByRole('button', { name: /close nick daicos research drawer/i })
    );
    expect(screen.queryByRole('dialog', { name: 'Nick Daicos' })).not.toBeInTheDocument();

    // Filter down to 0 matches (Changed AFL club) and confirm search input remains mounted!
    fireEvent.change(screen.getByLabelText('Role changes'), { target: { value: 'CLUB_CHANGE' } });
    expect(screen.getByText('No players match your filters')).toBeInTheDocument();
    expect(screen.getByLabelText('Search players')).toBeInTheDocument();

    // Also confirm external search filtering down to 0 rows keeps controls mounted while totalPlayers > 0
    rerender(
      <PlayerGrid
        {...defaultProps}
        players={[]}
        allPlayers={[multiYearPlayer]}
        totalPlayers={1}
        filters={{ ...defaultProps.filters, searchQuery: 'zzz' }}
      />
    );
    expect(screen.getByLabelText('Search players')).toHaveValue('zzz');
  });

  it('pins players into a head-to-head comparison drawer and renders late-season match splits inside the research drawer', () => {
    const daicos: DraftPlayer = {
      ...players[0],
      id: 'daicos',
      name: 'Nick Daicos',
      club: 'Collingwood',
      position: 'DEF/MID',
      previousPosition: 'MID',
      statsSeason: 2026,
      gamesPlayed: 22,
      stats: { goals: 1.0, tackles: 4.5 },
      seasonTotals: { goals: 22, tackles: 99 },
      statlyZScore: 4.2,
      statlyZBreakdown: [
        { category: 'goals', value: 1.0, zScore: 1.2 },
        { category: 'tackles', value: 4.5, zScore: 3.0 },
      ],
      statlyZMissingCategories: [],
    };
    const bontempelli: DraftPlayer = {
      ...players[0],
      id: 'bont',
      name: 'Marcus Bontempelli',
      club: 'Western Bulldogs',
      position: 'MID',
      statsSeason: 2026,
      gamesPlayed: 20,
      stats: { goals: 1.4, tackles: 5.8 },
      seasonTotals: { goals: 28, tackles: 116 },
      statlyZScore: 5.1,
      statlyZBreakdown: [
        { category: 'goals', value: 1.4, zScore: 1.8 },
        { category: 'tackles', value: 5.8, zScore: 3.3 },
      ],
      statlyZMissingCategories: [],
    };

    render(
      <PlayerGrid
        {...defaultProps}
        players={[bontempelli, daicos]}
        allPlayers={[bontempelli, daicos]}
        totalPlayers={2}
        selectedCategories={['goals', 'tackles']}
        matchLogsByPlayerId={{
          daicos: [
            {
              season: 2026,
              round: 1,
              opponent: 'Sydney',
              statlyZScore: -0.2,
              stats: { goals: 0, tackles: 2 },
            },
            {
              season: 2026,
              round: 2,
              opponent: 'Carlton',
              statlyZScore: 0.1,
              stats: { goals: 0, tackles: 3 },
            },
            {
              season: 2026,
              round: 3,
              opponent: 'Essendon',
              statlyZScore: 0.3,
              stats: { goals: 1, tackles: 3 },
            },
            {
              season: 2026,
              round: 14,
              opponent: 'Melbourne',
              statlyZScore: 1.5,
              stats: { goals: 2, tackles: 6 },
            },
            {
              season: 2026,
              round: 15,
              opponent: 'Geelong',
              statlyZScore: 1.9,
              stats: { goals: 2, tackles: 7 },
            },
            {
              season: 2026,
              round: 16,
              opponent: 'Hawthorn',
              statlyZScore: 2.1,
              stats: { goals: 2, tackles: 8 },
            },
          ],
        }}
      />
    );

    // Pin both targets and open Head-to-head player comparison
    fireEvent.click(screen.getByRole('button', { name: 'Pin Nick Daicos to comparison' }));
    expect(screen.getByText(/Pin at least one more player to compare head to head/i)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Pin Marcus Bontempelli to comparison' }));

    fireEvent.click(screen.getByRole('button', { name: 'Compare 2 players' }));
    const compareDialog = screen.getByRole('dialog', { name: 'Head-to-head player comparison' });
    expect(within(compareDialog).getByText('2 of 2 won')).toBeInTheDocument();
    expect(within(compareDialog).getByText('0 of 2 won')).toBeInTheDocument();
    expect(within(compareDialog).getByText('Top Z')).toBeInTheDocument();

    // Jump straight from comparison header into Nick Daicos's 3-year & match-splits drawer
    fireEvent.click(within(compareDialog).getByRole('button', { name: 'Nick Daicos' }));
    expect(
      screen.queryByRole('dialog', { name: 'Head-to-head player comparison' })
    ).not.toBeInTheDocument();

    const researchDrawer = screen.getByRole('dialog', { name: 'Nick Daicos' });
    expect(within(researchDrawer).getByText('From R13 (3 GP)')).toBeInTheDocument();
    expect(within(researchDrawer).getByText('Last 5 games')).toBeInTheDocument();
    expect(within(researchDrawer).getByText('5 of 6')).toBeInTheDocument();

    // Closing the disclosure removes its inner controls from the modal focus trap and wraps Tab cleanly
    const splitsSummary = within(researchDrawer).getByText('Role splits, consistency & match log');
    fireEvent.click(splitsSummary);
    const detailsEl = splitsSummary.closest('details')!;
    detailsEl.open = false;
    fireEvent.change(detailsEl);
    splitsSummary.focus();
    fireEvent.keyDown(researchDrawer, { key: 'Tab' });
    expect(
      within(researchDrawer).getByRole('button', { name: /close nick daicos research drawer/i })
    ).toHaveFocus();
  });

  it('sorts by positional VORP, filters out mid-season bye clashes, and toggles <50% TOG sub-affected games in the research drawer', () => {
    const midStar: DraftPlayer = {
      ...players[0],
      id: 'mid-star',
      name: 'Nick Daicos',
      club: 'Collingwood',
      position: 'MID',
      adp: 2.0,
      rosteredPct: 99,
      byeRounds: [13],
      timeOnGroundPct: 88.4,
      statsSeason: 2026,
      gamesPlayed: 22,
      stats: { goals: 1.0, tackles: 4.5 },
      seasonTotals: { goals: 22, tackles: 99 },
      statlyZScore: 4.2,
      statlyZBreakdown: [
        { category: 'goals', value: 1.0, zScore: 1.2 },
        { category: 'tackles', value: 4.5, zScore: 3.0 },
      ],
      statlyZMissingCategories: [],
    };
    const midReplacement: DraftPlayer = {
      ...players[0],
      id: 'mid-rep',
      name: 'Solid Midfielder',
      club: 'Carlton',
      position: 'MID',
      adp: 20.0,
      byeRounds: [14],
      timeOnGroundPct: 81.0,
      statsSeason: 2026,
      gamesPlayed: 20,
      stats: { goals: 0.8, tackles: 4.0 },
      seasonTotals: { goals: 16, tackles: 80 },
      statlyZScore: 2.6,
      statlyZBreakdown: [
        { category: 'goals', value: 0.8, zScore: 0.8 },
        { category: 'tackles', value: 4.0, zScore: 1.8 },
      ],
      statlyZMissingCategories: [],
    };
    const scarceRuck: DraftPlayer = {
      ...players[0],
      id: 'ruc-star',
      name: 'Max Gawn',
      club: 'Melbourne',
      position: 'RUC',
      adp: 15.5,
      rosteredPct: 94,
      byeRounds: [14],
      timeOnGroundPct: 85.2,
      injuryStatus: 'injured',
      injuryDetail: 'Hamstring',
      injuryReturn: '2-3 weeks',
      statsSeason: 2026,
      gamesPlayed: 19,
      stats: { goals: 0.6, tackles: 3.8 },
      seasonTotals: { goals: 11, tackles: 72 },
      statlyZScore: 3.5,
      statlyZBreakdown: [
        { category: 'goals', value: 0.6, zScore: 0.7 },
        { category: 'tackles', value: 3.8, zScore: 2.8 },
      ],
      statlyZMissingCategories: [],
    };
    const ruckReplacement: DraftPlayer = {
      ...players[0],
      id: 'ruc-rep',
      name: 'Backup Ruck',
      club: 'Hawthorn',
      position: 'RUC',
      adp: 75.0,
      byeRounds: [15],
      timeOnGroundPct: 72.0,
      statsSeason: 2026,
      gamesPlayed: 12,
      stats: { goals: 0.2, tackles: 1.8 },
      seasonTotals: { goals: 2, tackles: 22 },
      statlyZScore: -0.7,
      statlyZBreakdown: [
        { category: 'goals', value: 0.2, zScore: -0.4 },
        { category: 'tackles', value: 1.8, zScore: -0.3 },
      ],
      statlyZMissingCategories: [],
    };

    function Harness() {
      const [sortBy, setSortBy] = useState<'statlyZ' | 'vorp'>('statlyZ');
      return (
        <PlayerGrid
          {...defaultProps}
          players={[midStar, scarceRuck, midReplacement, ruckReplacement]}
          allPlayers={[midStar, scarceRuck, midReplacement, ruckReplacement]}
          totalPlayers={4}
          selectedCategories={['goals', 'tackles']}
          vorpConfig={{
            teamCount: 1,
            positionLimits: { DEF: 1, MID: 1, RUC: 1, FWD: 1 },
          }}
          filters={{
            ...defaultProps.filters,
            sortBy,
            onSortChange: (next) => setSortBy(next as 'statlyZ' | 'vorp'),
          }}
          matchLogsByPlayerId={{
            'ruc-star': [
              {
                season: 2026,
                round: 1,
                opponent: 'Sydney',
                statlyZScore: -1.2,
                stats: { goals: 0, tackles: 1, time_on_ground_percentage: 31 },
              },
              {
                season: 2026,
                round: 2,
                opponent: 'Geelong',
                statlyZScore: 1.6,
                stats: { goals: 1, tackles: 5, time_on_ground_percentage: 86 },
              },
              {
                season: 2026,
                round: 3,
                opponent: 'Brisbane',
                statlyZScore: 1.8,
                stats: { goals: 1, tackles: 6, time_on_ground_percentage: 88 },
              },
            ],
          }}
        />
      );
    }

    // Need React imported as value for useState in Harness -> use screen/fireEvent via controlled wrapper
    render(<Harness />);

    const table = screen.getByRole('table', { name: /available draft players/i });
    const gawnRow = within(table).getByRole('row', { name: /max gawn/i });
    expect(within(gawnRow).getByText('Bye R14')).toBeInTheDocument();
    expect(within(gawnRow).getByText('Injured: Hamstring (2-3 weeks)')).toBeInTheDocument();
    expect(within(gawnRow).getByText('85% TOG')).toBeInTheDocument();
    expect(within(gawnRow).getByText(/VORP \+4\.20/i)).toBeInTheDocument();

    // Sort by VORP puts Max Gawn (+4.20 VORP) ahead of Nick Daicos (+1.60 VORP)
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'vorp' } });
    const dataRows = within(table).getAllByRole('row').slice(2);
    expect(dataRows[0]).toHaveTextContent('Max Gawn');

    // Filter out R13 bye removes Nick Daicos
    fireEvent.change(screen.getByLabelText('Bye round'), { target: { value: 'AVOID_R13' } });
    expect(within(table).queryByText('Nick Daicos')).not.toBeInTheDocument();
    expect(within(table).getByText('Max Gawn')).toBeInTheDocument();

    // Open Max Gawn's research drawer and toggle <50% TOG sub-affected match exclusion
    fireEvent.click(screen.getByRole('button', { name: 'Max Gawn, view multi-year stats' }));
    const drawer = screen.getByRole('dialog', { name: 'Max Gawn' });
    expect(within(drawer).getByText(/Full games >=50% TOG \(2 GP\)/i)).toBeInTheDocument();

    const excludeSubBtn = within(drawer).getByRole('button', {
      name: /Exclude <50% TOG \(1\)/i,
    });
    fireEvent.click(excludeSubBtn);
    expect(excludeSubBtn).toHaveAttribute('aria-pressed', 'true');
    expect(within(drawer).getByText('2 of 2')).toBeInTheDocument();
  });

  it('supports private tier/fade tags, Avoid filtering, saving scouting notes, and CSV export', async () => {
    const onSaveWatchlistNote = vi.fn().mockResolvedValue(undefined);
    const twoPlayers: DraftPlayer[] = [
      {
        ...players[0],
        id: 'p-1',
        name: 'Nick Daicos',
        club: 'Collingwood',
        position: 'DEF/MID',
      },
      {
        ...players[0],
        id: 'p-2',
        name: 'Max Gawn',
        club: 'Melbourne',
        position: 'RUC',
      },
    ];

    render(
      <PlayerGrid
        {...defaultProps}
        players={twoPlayers}
        allPlayers={twoPlayers}
        totalPlayers={2}
        selection={{
          ...defaultProps.selection,
          watchedPlayerIds: ['p-1', 'p-2'],
          notesByPlayerId: new Map([
            ['p-1', '[Tier 1] Lock at pick 1'],
            ['p-2', '[Avoid] Soft tissue risk'],
          ]),
        }}
        actions={{
          ...defaultProps.actions,
          onSaveWatchlistNote,
        }}
      />
    );

    const table = screen.getByRole('table', { name: /available draft players/i });
    expect(within(table).getByText('Tier 1')).toBeInTheDocument();
    expect(within(table).getByText('Avoid')).toBeInTheDocument();

    // Hide Avoid / Fade hides Max Gawn while keeping Nick Daicos
    fireEvent.change(screen.getByLabelText('Shortlist'), {
      target: { value: 'HIDE_AVOID' },
    });
    expect(within(table).getByText('Nick Daicos')).toBeInTheDocument();
    expect(within(table).queryByText('Max Gawn')).not.toBeInTheDocument();

    // Avoid / Fade only isolates Max Gawn
    fireEvent.change(screen.getByLabelText('Shortlist'), {
      target: { value: 'AVOID' },
    });
    expect(within(table).queryByText('Nick Daicos')).not.toBeInTheDocument();
    expect(within(table).getByText('Max Gawn')).toBeInTheDocument();

    // Export CSV button is accessible and present
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeInTheDocument();

    // Open Max Gawn's drawer, switch tag to Sleeper, edit note, and save
    fireEvent.click(screen.getByRole('button', { name: 'Max Gawn, view multi-year stats' }));
    const drawer = screen.getByRole('dialog', { name: 'Max Gawn' });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Sleeper' }));
    fireEvent.change(within(drawer).getByLabelText('Scouting note'), {
      target: { value: 'Value if he falls to R3' },
    });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save note' }));

    await waitFor(() => {
      expect(onSaveWatchlistNote).toHaveBeenCalledWith('p-2', '[Sleeper] Value if he falls to R3');
    });
  });
});
