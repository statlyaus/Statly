import '@testing-library/jest-dom';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/cache', () => ({
  unstable_cache: (read: (...args: unknown[]) => unknown) => read,
}));
vi.mock('@/server/players/currentStatsSeason', () => ({
  resolveCurrentStatsSeason: async () => 2026,
}));
vi.mock('@/server/players/playerPoolReadModel', () => ({ listStatSeasons: async () => [2026] }));
vi.mock('@/server/rankings/getCategoryRankings', () => ({
  getCategoryRankings: async () => ({ players: [] }),
}));

import RankingsPage from '@/app/(app)/rankings/page';
import NineCategoryRankingsTable from '../NineCategoryRankingsTable';

const classes = (element: Element | null | undefined) =>
  [...(element?.classList ?? [])].sort().join(' ');
const sorted = (text: string) => text.split(' ').sort().join(' ');

const TIERS = [
  {
    zScores: [2, 9],
    label: 'Elite',
    cell: 'bg-success font-bold text-background',
  },
  {
    zScores: [1, 1.99],
    label: 'Excellent',
    cell: 'bg-success-soft font-bold text-success',
  },
  {
    zScores: [0.5, 0.99],
    label: 'Above average',
    cell: 'bg-secondary font-bold text-secondary-foreground',
  },
  {
    zScores: [-0.5, 0, 0.49],
    label: 'Average',
    cell: 'bg-muted font-medium text-foreground',
    // The legend panel is bg-muted, so its chip needs an edge.
    legend: 'border border-border bg-card font-medium text-muted-foreground',
  },
  {
    zScores: [-1, -0.51],
    label: 'Below average',
    cell: 'bg-warning-soft font-medium text-warning-text',
  },
  {
    zScores: [-1.01, -9],
    label: 'Poor',
    cell: 'border border-foreground bg-card font-medium text-foreground',
  },
];

describe('rankings stat tiers', () => {
  it.each(TIERS)('$label cells keep their thresholds, look and label, with no icon', (tier) => {
    for (const zScore of tier.zScores) {
      const { unmount } = render(
        <NineCategoryRankingsTable
          players={[
            {
              playerId: 'p1',
              playerName: 'Alpha',
              team: 'Geelong',
              position: 'MID',
              games: 10,
              overall: 1,
              rank: 1,
              categories: { goals: { perGame: 2, zScore } },
            },
          ]}
        />
      );
      const chip = screen.getByText(tier.label).parentElement;
      // `max-md:` lays the same cell out as a labelled pair on phones.
      const wide = classes(chip)
        .split(' ')
        .filter((name) => !name.startsWith('max-md:'));
      expect(wide.join(' ')).toBe(
        sorted(`rounded px-1 py-1 text-xs [print-color-adjust:exact] ${tier.cell}`)
      );
      expect(chip?.querySelector('svg')).toBeNull();
      unmount();
    }
  });

  it('lists every tier in the legend, strongest first', async () => {
    render(await RankingsPage());
    const panel = screen.getByRole('heading', { name: 'Stat strength legend' }).parentElement!;
    const chips = within(within(panel).getAllByRole('list')[0]).getAllByRole('listitem');

    expect(chips.map((chip) => chip.textContent)).toEqual(TIERS.map((tier) => tier.label));
    chips.forEach((chip, index) => {
      const tier = TIERS[index];
      expect(classes(chip)).toBe(
        sorted(`rounded px-2 py-1 [print-color-adjust:exact] ${tier.legend ?? tier.cell}`)
      );
    });
    expect(panel.querySelector('svg')).toBeNull();
  });
});
