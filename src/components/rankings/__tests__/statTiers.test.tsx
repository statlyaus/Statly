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
    range: 'Z ≥ 2.0',
    icon: 'lucide-flame',
    cell: 'bg-success text-background',
  },
  {
    zScores: [1, 1.99],
    label: 'Excellent',
    range: 'Z ≥ 1.0',
    icon: 'lucide-star',
    cell: 'bg-success-soft text-success',
  },
  {
    zScores: [0.5, 0.99],
    label: 'Above average',
    range: 'Z ≥ 0.5',
    icon: 'lucide-trending-up',
    cell: 'bg-secondary text-secondary-foreground',
  },
  {
    zScores: [-0.5, 0, 0.49],
    label: 'Average',
    range: 'Z ≥ -0.5',
    icon: 'lucide-minus',
    cell: 'bg-muted text-foreground',
    // The legend panel is bg-muted, so its chip needs an edge.
    legend: 'border border-border bg-card text-muted-foreground',
  },
  {
    zScores: [-1, -0.51],
    label: 'Below average',
    range: 'Z ≥ -1.0',
    icon: 'lucide-trending-down',
    cell: 'bg-warning-soft text-warning-text',
  },
  {
    zScores: [-1.01, -9],
    label: 'Poor',
    range: 'Z < -1.0',
    icon: 'lucide-arrow-down',
    cell: 'border border-foreground bg-card text-foreground',
  },
];

describe('rankings stat tiers', () => {
  it.each(TIERS)('$label cells keep their thresholds, look, icon and label', (tier) => {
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
      const chip = screen.getByText(tier.label).parentElement?.parentElement;
      // `max-md:` lays the same cell out as a labelled pair on phones.
      const wide = classes(chip)
        .split(' ')
        .filter((name) => !name.startsWith('max-md:'));
      expect(wide.join(' ')).toBe(sorted(`rounded px-1 py-1 text-xs ${tier.cell}`));
      expect(chip?.querySelector('svg')).toHaveClass(tier.icon, 'mx-auto', 'size-3.5');
      unmount();
    }
  });

  it('lists every tier in the legend, strongest first', async () => {
    render(await RankingsPage());
    const panel = screen.getByRole('heading', { name: 'Stat strength legend' }).parentElement!;
    const chips = within(panel).getAllByText(/\(Z [≥<]/u);

    expect(chips.map((chip) => chip.textContent)).toEqual(
      TIERS.map((tier) => `${tier.label} (${tier.range})`)
    );
    chips.forEach((chip, index) => {
      const tier = TIERS[index];
      expect(classes(chip)).toBe(
        sorted(`inline-flex items-center gap-1 px-2 py-1 rounded ${tier.legend ?? tier.cell}`)
      );
      expect(chip.querySelector('svg')).toHaveClass(tier.icon, 'size-3.5');
      expect(chip.querySelector('svg')).not.toHaveClass('mx-auto');
    });
  });
});
