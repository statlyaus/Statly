import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import NineCategoryRankingsTable from '../NineCategoryRankingsTable';

const TIERS = [
  { zScores: [1, 1.99, 9], type: 'font-bold', spoken: 'far better than average' },
  { zScores: [0.99, 0, -1], type: 'text-foreground', spoken: null },
  { zScores: [-1.01, -9], type: 'text-muted-foreground', spoken: 'far worse than average' },
];
const show = (zScore: number, categories: ('goals' | 'disposalEffPct')[] = ['goals']) =>
  render(
    <NineCategoryRankingsTable
      categories={categories}
      players={[
        {
          playerId: 'p1',
          playerName: 'Alpha',
          team: 'Geelong',
          position: 'MID',
          games: 10,
          overall: 1,
          rank: 1,
          categories: {
            goals: { perGame: 2.5, zScore },
            disposalEffPct: { perGame: 77.94, zScore: 0 },
          },
        },
      ]}
    />
  );

describe('rankings stat tiers', () => {
  it.each(TIERS)('sets a $spoken stat in $type and says so', ({ zScores, type, spoken }) => {
    for (const zScore of zScores) {
      const { unmount } = show(zScore);
      const number = screen.getByText('2.5');
      expect(number).toHaveClass(type);
      if (type !== 'font-bold') expect(number).not.toHaveClass('font-bold');
      expect(number.querySelector('.sr-only')?.textContent?.trim() ?? null).toBe(spoken);
      unmount();
    }
  });

  it('puts no icon, colour, box or dash with any number', () => {
    for (const zScore of [3, 0, -3]) {
      const { container, unmount } = show(zScore);
      const number = screen.getByText('2.5');
      const cell = number.closest('td')!;
      expect(cell.querySelector('svg')).toBeNull();
      const colours = [...number.classList].filter((name) => /^text-(?!\[)/u.test(name));
      expect(['text-foreground', 'text-muted-foreground']).toEqual(expect.arrayContaining(colours));
      for (const element of [cell, number]) {
        expect(element.className).not.toMatch(/(?:^|\s)(?:[\w-]+:)*(?:bg-|border|rounded)/u);
      }
      expect(container.querySelector('tbody')?.textContent).not.toMatch(/[–—]/u);
      unmount();
    }
  });

  it('leaves the percent sign to the heading', () => {
    show(0, ['goals', 'disposalEffPct']);
    expect(screen.getByText('77.9')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^DE%, (?!punt)/u })).toBeInTheDocument();
  });

  it('drops the decimal from 100 up, as in metres gained', () => {
    render(
      <NineCategoryRankingsTable
        categories={['metresGained']}
        players={[
          {
            playerId: 'p1',
            playerName: 'Alpha',
            team: 'Geelong',
            position: 'MID',
            games: 10,
            overall: 1,
            rank: 1,
            categories: { metresGained: { perGame: 397.5, zScore: 0 } },
          },
        ]}
      />
    );
    expect(screen.getByText('398')).toBeInTheDocument();
  });
});
