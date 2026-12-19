import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';

import PlayerChart from '@/components/players/PlayerChart';

const lineProps = vi.hoisted(() => ({ current: null as Record<string, unknown> | null }));

// jsdom has no canvas; stand in for react-chartjs-2 the way it renders (role img, canvas props
// spread on the canvas, fallbackContent as children) and keep the props for option checks.
vi.mock('react-chartjs-2', () => ({
  Line: (props: Record<string, unknown>) => {
    lineProps.current = props;
    const { fallbackContent, data: _data, options: _options, ...canvasProps } = props;
    return (
      <canvas role="img" {...(canvasProps as ComponentProps<'canvas'>)}>
        {fallbackContent as React.ReactNode}
      </canvas>
    );
  },
}));

const matches = [
  {
    season: 2025,
    round: 2,
    totalValue: 12.5,
    opposition: 'Geelong',
    categories: { goals: 2, tackles: 5 },
  },
  {
    season: 2025,
    round: 1,
    totalValue: 8.25,
    opposition: 'Carlton',
    categories: { goals: 1, tackles: 3 },
  },
  {
    season: 2025,
    round: 3,
    totalValue: 10,
    opposition: 'Sydney',
    categories: { goals: 0, tackles: 7 },
  },
];

describe('PlayerChart', () => {
  it('names the chart with a one-line summary of the rounds, latest and best values', () => {
    render(<PlayerChart playerName="Sam Example" matchData={matches} />);

    expect(
      screen.getByRole('img', {
        name: 'Sam Example’s Statly Z over 3 rounds. Latest +10.00 in Round 3 against Sydney. Best +12.50 in Round 2 against Geelong.',
      })
    ).toBeInTheDocument();
  });

  it('lists every round, opponent and value in a values table', () => {
    render(<PlayerChart playerName="Sam Example" matchData={matches} />);

    expect(screen.getByText('Show the values')).toBeVisible();
    const table = screen.getByRole('table', { name: 'Sam Example’s Statly Z in each round' });
    const rows = within(table).getAllByRole('row');
    expect(rows.map((row) => row.textContent)).toEqual([
      'RoundOpponentStatly Z',
      'Round 1Carlton+8.25',
      'Round 2Geelong+12.50',
      'Round 3Sydney+10.00',
    ]);
  });

  it('draws straight segments with no animation', () => {
    render(<PlayerChart playerName="Sam Example" matchData={matches} />);

    const props = lineProps.current as {
      data: { datasets: Array<{ tension: number }> };
      options: { animation: unknown };
    };
    expect(props.data.datasets[0]?.tension).toBe(0);
    expect(props.options.animation).toBe(false);
  });

  it('shows real per-game category averages instead of a category count', () => {
    render(<PlayerChart playerName="Sam Example" matchData={matches} />);

    expect(screen.queryByText('Category averages')).not.toBeInTheDocument();
    expect(screen.getByText('Goals a game').nextSibling).toHaveTextContent('1.0');
    expect(screen.getByText('Tackles a game').nextSibling).toHaveTextContent('5.0');
  });

  it('renders negative and zero Statly Z values without clamping the y-axis at zero', () => {
    render(
      <PlayerChart
        playerName="Sam Example"
        matchData={[
          { season: 2026, round: 1, totalValue: -1.45, opposition: 'Carlton' },
          { season: 2026, round: 2, totalValue: 0, opposition: 'Geelong' },
        ]}
      />
    );

    const table = screen.getByRole('table', { name: 'Sam Example’s Statly Z in each round' });
    const rows = within(table).getAllByRole('row');
    expect(rows.map((row) => row.textContent)).toEqual([
      'RoundOpponentStatly Z',
      'Round 1Carlton-1.45',
      'Round 2Geelong0.00',
    ]);

    const props = lineProps.current as {
      options: { scales?: { y?: { beginAtZero?: boolean } } };
    };
    expect(props.options.scales?.y?.beginAtZero).not.toBe(true);
  });
});
