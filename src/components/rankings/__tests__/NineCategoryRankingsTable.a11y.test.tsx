import { fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import NineCategoryRankingsTable, {
  type PlayerCategoryRanking,
} from '../NineCategoryRankingsTable';
import { FANTASY_CATEGORIES, REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

const player: PlayerCategoryRanking = {
  playerId: 'p1',
  playerName: 'Alpha',
  team: 'TEAM',
  position: 'MID',
  games: 10,
  overall: 1.2,
  rank: 1,
  categories: {
    goals: { perGame: 1.1, zScore: 0.5 },
    scoreInvolvements: { perGame: 5.2, zScore: 0.6 },
    metresGained: { perGame: 380.4, zScore: 0.8 },
    contestedPossessions: { perGame: 9.4, zScore: 1.2 },
    clearances: { perGame: 4.1, zScore: 0.3 },
    tackles: { perGame: 3.2, zScore: 0.7 },
    intercepts: { perGame: 1.5, zScore: 0.4 },
    contestedMarks: { perGame: 0.8, zScore: 0.9 },
    disposalEffPct: { perGame: null, zScore: null },
  },
};

const secondPlayer: PlayerCategoryRanking = {
  playerId: 'p2',
  playerName: 'Beta',
  team: 'CLUB',
  position: 'DEF/MID',
  games: 4,
  overall: 0.8,
  rank: 2,
  categories: {
    goals: { perGame: 0.1, zScore: -1.5 },
    scoreInvolvements: { perGame: 6.8, zScore: 1.4 },
    metresGained: { perGame: 450.0, zScore: 1.2 },
    contestedPossessions: { perGame: 10.2, zScore: 1.3 },
    clearances: { perGame: 5.0, zScore: 0.8 },
    tackles: { perGame: 5.0, zScore: 1.1 },
    intercepts: { perGame: 2.2, zScore: 0.7 },
    contestedMarks: { perGame: 0.4, zScore: 0.2 },
    disposalEffPct: { perGame: 78.5, zScore: 0.6 },
  },
};

describe('NineCategoryRankingsTable accessibility', () => {
  it('heads one column per league category, labelled from the category definitions', () => {
    render(<NineCategoryRankingsTable players={[player]} />);

    const headers = screen.getAllByRole('columnheader').map((th) => th.textContent ?? '');
    const categoryHeaders = headers.slice(4).map((text) => text.replace('avg/z', ''));
    expect(categoryHeaders).toEqual(
      REAL_DATA_NINE_CATEGORY_PRESET.map((key) => FANTASY_CATEGORIES[key].shortLabel)
    );
    expect(screen.getAllByTitle('Score Involvements').length).toBeGreaterThan(0);
  });

  it('leaves the box of a missing stat empty, never a dash, a word or zero', () => {
    render(<NineCategoryRankingsTable players={[player]} />);

    const cells = within(screen.getAllByRole('row')[1]).getAllByRole('cell');
    const box = cells.at(-1)!.cloneNode(true) as HTMLElement;
    // Only a screen reader is told in words.
    expect(box.querySelector('.sr-only')).toHaveTextContent('not recorded');
    box.querySelector('.sr-only')?.remove();
    expect(box.textContent?.trim()).toBe('');
    expect(cells.at(-1)).not.toHaveTextContent('0.0');
  });

  it('punts categories, re-ranks rows with signed movement, and resets punts', () => {
    render(<NineCategoryRankingsTable players={[player, secondPlayer]} />);

    const puntGoals = screen.getByRole('button', { name: 'G, punt Goals' });
    expect(puntGoals).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(puntGoals);
    expect(puntGoals).toHaveAttribute('aria-pressed', 'true');
    expect(puntGoals.querySelector('abbr')).toHaveClass('line-through');

    // Beta moves from rank 2 to rank 1 (up 1), Alpha moves from rank 1 to rank 2 (down 1)
    const rows = screen.getAllByRole('row');
    expect(within(rows[1]).getByText('Beta')).toBeInTheDocument();
    expect(within(rows[1]).getByText('up 1')).toBeInTheDocument();
    expect(within(rows[2]).getByText('Alpha')).toBeInTheDocument();
    expect(within(rows[2]).getByText('down 1')).toBeInTheDocument();

    const resetButton = screen.getByRole('button', { name: 'Reset punts' });
    fireEvent.click(resetButton);
    expect(puntGoals).toHaveAttribute('aria-pressed', 'false');
    expect(within(screen.getAllByRole('row')[1]).getByText('Alpha')).toBeInTheDocument();
  });

  it('prevents punting the last remaining active category', () => {
    render(<NineCategoryRankingsTable players={[player]} categories={['goals', 'tackles']} />);

    const puntGoals = screen.getByRole('button', { name: 'G, punt Goals' });
    const puntTackles = screen.getByRole('button', { name: 'T, punt Tackles' });

    fireEvent.click(puntGoals);
    expect(puntGoals).toHaveAttribute('aria-pressed', 'true');
    expect(puntTackles).toBeDisabled();
    expect(screen.getByText('Keep at least one active category.')).toBeInTheDocument();
  });

  it('filters by dual position and minimum games, and toggles Per-game vs Z-score display', () => {
    render(<NineCategoryRankingsTable players={[player, secondPlayer]} />);
    const table = () => within(screen.getByRole('table'));

    const dppButton = screen.getByRole('button', { name: 'Dual position only' });
    expect(dppButton).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(dppButton);
    expect(dppButton).toHaveAttribute('aria-pressed', 'true');
    expect(table().getByText('Beta')).toBeInTheDocument();
    expect(table().queryByText('Alpha')).not.toBeInTheDocument();

    // Minimum games 5+ excludes Beta (4 games)
    fireEvent.change(screen.getByLabelText('Minimum games'), { target: { value: '5' } });
    expect(screen.getByText('No matching players')).toBeInTheDocument();

    // Clear DPP filter -> Alpha (10 games) appears
    fireEvent.click(dppButton);
    expect(table().getByText('Alpha')).toBeInTheDocument();

    // Switch display to Z-score
    const zScoreBtn = screen.getByRole('button', { name: 'Z-scores' });
    fireEvent.click(zScoreBtn);
    expect(zScoreBtn).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('+0.5')).toBeInTheDocument();
  });

  it('renders custom league selector when member leagues are provided and uses tabular-nums for rank without rounded-full pill', () => {
    render(
      <NineCategoryRankingsTable
        players={[player]}
        leagueOptions={[{ id: 'lg_1', name: 'Punt Club' }]}
        selectedLeagueId="lg_1"
        categories={['goals', 'hitouts']}
      />
    );

    const leagueSelect = screen.getByLabelText('League categories') as HTMLSelectElement;
    expect(leagueSelect.value).toBe('lg_1');
    expect(screen.getByRole('option', { name: 'Statly 9-cat standard' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Punt Club' })).toBeInTheDocument();

    const rankCell = within(screen.getAllByRole('row')[1]).getAllByRole('cell')[0];
    expect(rankCell).toHaveClass('tabular-nums');
    expect(rankCell.querySelector('.rounded-full')).toBeNull();
  });
});
