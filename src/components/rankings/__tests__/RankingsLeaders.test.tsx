// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import NineCategoryRankingsTable, {
  type PlayerCategoryRanking,
} from '../NineCategoryRankingsTable';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const ranked = (
  name: string,
  position: string,
  overall: number,
  goals: number | null
): PlayerCategoryRanking => ({
  playerId: name,
  playerName: name,
  team: 'Geelong',
  position,
  games: 10,
  overall,
  rank: 0,
  categories: {
    goals: { perGame: goals, zScore: goals },
    tackles: { perGame: overall, zScore: overall - (goals ?? 0) },
  },
});
const players = [
  ranked('Ann', 'MID', 9, 0.5),
  ranked('Bea', 'FWD', 7, 3),
  ranked('Cat', 'MID', 5, 1),
  ranked('Dot', 'MID', 3, 2),
  ranked('Eve', 'RUC', 1, null),
].map((player, index) => ({ ...player, rank: index + 1 }));

const show = () =>
  render(<NineCategoryRankingsTable players={players} categories={['goals', 'tackles']} />);
const leaders = (title: string) =>
  within(screen.getByRole('region', { name: title }))
    .getAllByRole('link')
    .map((link) => link.textContent);
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('the top three above the rankings', () => {
  it('follows the position and the stat in view', () => {
    show();
    expect(leaders('Top three players by total Z')).toEqual([
      'AnnGEE MID',
      'BeaGEE FWD',
      'CatGEE MID',
    ]);
    press('Midfielders');
    expect(leaders('Top three midfielders by total Z')[2]).toBe('DotGEE MID');
    press('All');
    press('G, Goals');
    expect(leaders('Top three players by goals').map((text) => text?.slice(0, 3))).toEqual([
      'Bea',
      'Dot',
      'Cat',
    ]);
  });

  it('stays the best three while the reader searches or reverses the order', () => {
    show();
    const before = leaders('Top three players by total Z');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'eve' } });
    expect(leaders('Top three players by total Z')).toEqual(before);
    press('Rank');
    expect(leaders('Top three players by total Z')).toEqual(before);
  });

  it('leaves out a player with no number for the stat', () => {
    show();
    press('Rucks');
    press('G, Goals');
    expect(screen.queryByRole('region', { name: /^Top three/u })).not.toBeInTheDocument();
  });

  it('says fewest where a low number wins', () => {
    render(
      <NineCategoryRankingsTable
        players={players}
        categories={['goals', 'tackles']}
        categoryDirections={{ goals: 'LOW_WINS' }}
      />
    );
    press('G, Goals');
    expect(leaders('Top three players by fewest goals')[0]).toBe('BeaGEE FWD');
  });

  it('ranks without a punted stat, like the table', () => {
    show();
    press('T, punt Tackles');
    expect(leaders('Top three players by total Z')[0]).toBe('BeaGEE FWD');
  });
});
