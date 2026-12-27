import { fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { PlayerTableRow } from '@/components/draft/PlayerGridRow';
import type { ProjectedResearchPlayer } from '@/components/draft/playerResearchModel';

const player: ProjectedResearchPlayer = {
  id: 'player-1',
  name: 'Pat Player',
  position: 'MID',
  club: 'Collingwood',
  isAvailable: true,
  stats: { goals: 1.234, disposalEffPct: 71.26 },
  seasonTotals: { goals: 1234, disposalEffPct: 71.26 },
};

type RowProps = ComponentProps<typeof PlayerTableRow>;

function renderRow(overrides: Partial<RowProps> = {}, armedPlayerId: string | null = null) {
  const props: RowProps = {
    player,
    index: 0,
    isFocused: false,
    isSelected: false,
    isQueued: false,
    isWatched: false,
    isLoading: false,
    isQueueMutationPending: false,
    isWatchlistPending: false,
    selectionInFlight: false,
    canMakePick: true,
    pendingSelectionId: null,
    visibleCategories: ['goals', 'disposalEffPct'],
    onKeyDown: vi.fn(),
    onFocusChange: vi.fn(),
    pickControls: {
      armedPlayerId,
      hasSpot: () => true,
      onArm: vi.fn(),
      onConfirm: vi.fn(),
      onCancel: vi.fn(),
    },
    onAddToQueue: vi.fn(),
    onToggleWatchlist: vi.fn(),
    onInspectPlayer: vi.fn(),
    registerRow: vi.fn(),
    ...overrides,
  };
  render(
    <table>
      <tbody>
        <PlayerTableRow {...props} />
      </tbody>
    </table>
  );
  return props;
}

const actionButtons = () =>
  [...screen.getByRole('row').lastElementChild!.querySelectorAll('button')].map((button) => [
    button.dataset.rowSlot,
    button.getAttribute('aria-label'),
  ]);

const watch = ['watch', 'Watch Pat Player'];
const queue = ['queue', 'Queue Pat Player'];
const compare = ['compare', 'Compare Pat Player across seasons'];

describe('PlayerTableRow actions', () => {
  it.each<[string, Partial<RowProps>, string | null, (string | undefined)[][]]>([
    ['the draft room', { mode: 'draft' }, null, [watch, queue, ['select', 'Select Pat Player']]],
    [
      'an armed pick',
      { mode: 'draft' },
      'player-1',
      [['watch', 'Cancel pick: Pat Player'], queue, ['select', 'Confirm pick: Pat Player']],
    ],
    ['research with a queue', { mode: 'research' }, null, [watch, queue, compare]],
    [
      'research with a watchlist only',
      { mode: 'research', canManageQueue: false },
      null,
      [watch, compare],
    ],
    [
      'research with no shortlist',
      { mode: 'research', canManageShortlist: false },
      null,
      [compare],
    ],
  ])('shows the buttons for %s', (_name, overrides, armedPlayerId, expected) => {
    renderRow(overrides, armedPlayerId);
    expect(actionButtons()).toEqual(expected);
  });

  it('keeps the icon on phones only when Compare is the whole cell', () => {
    renderRow({ mode: 'research', canManageShortlist: false });
    const button = screen.getByRole('button', { name: 'Compare Pat Player across seasons' });
    expect(button.querySelector('svg')).not.toHaveClass('hidden');
  });

  it('runs each action once without also opening the row', () => {
    const props = renderRow({ mode: 'research' });
    fireEvent.click(screen.getByRole('button', { name: 'Watch Pat Player' }));
    expect(props.onToggleWatchlist).toHaveBeenCalledExactlyOnceWith(player);
    expect(props.onInspectPlayer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Compare Pat Player across seasons' }));
    expect(props.onInspectPlayer).toHaveBeenCalledExactlyOnceWith(player);
  });
});

describe('PlayerTableRow numbers', () => {
  it.each([
    ['perGame', 'Goals: 1.2'],
    ['totals', 'Goals: 1,234'],
  ] as const)('shows %s stats', (statBasis, goals) => {
    renderRow({ statBasis });
    expect(screen.getByRole('cell', { name: goals })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: /: 71\.3%$/ })).toBeInTheDocument();
  });

  it.each([
    [0.42, '+0.42 YoY'],
    [-0.42, '-0.42 YoY'],
    [0.004, '0.00 YoY'],
    [-0.004, '0.00 YoY'],
    [-0.006, '-0.01 YoY'],
  ])('shows a change of %s as %s', (yoyZDelta, text) => {
    renderRow({ player: { ...player, yoyZDelta } });
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('shows a change of exactly -0.005 as 0.00, the same as VORP', () => {
    renderRow({ player: { ...player, gamesPlayed: 1, yoyZDelta: -0.005, vorpScore: -0.005 } });
    expect(screen.getByText('0.00 YoY')).toBeInTheDocument();
    expect(screen.getByText('VORP 0.00')).toBeInTheDocument();
  });
});
