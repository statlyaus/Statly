import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { ShareCardModel } from '@/components/aflTradeStory/shareCardModel';
import { TradeShareCard } from '@/components/aflTradeStory/TradeShareCard';

/**
 * The share card's chart draws a gridline only where it can label its value, so no line on the card
 * is left for the reader to guess at (Apple HIG, Charting data).
 */

const card = (lead: number[], other: number[]): ShareCardModel => ({
  kicker: '2020 trade',
  title: 'Geelong ⇄ GWS',
  verdict: 'Geelong are ahead',
  lead: '+10.0',
  leadUnit: 'PAV so far',
  footer: 'statly.com.au',
  alt: '',
  chart: {
    kind: 'lines',
    points: [
      { checkpoint: { kind: 'trade', season: 2020 }, label: 'Trade' },
      { checkpoint: { kind: 'season_end', season: 2021 }, label: '2021' },
      { checkpoint: { kind: 'season_end', season: 2022 }, label: '2022' },
    ],
    clubs: [
      { clubId: 'club:gee', clubName: 'Geelong', got: 'Jeremy Cameron', held: lead, lead: true },
      { clubId: 'club:gws', clubName: 'GWS', got: 'pick 13', held: other, lead: false },
    ],
  },
});

/** The gridlines: the card's only white lines at 60% opacity. */
const gridValues = (model: ShareCardModel) => {
  const { container } = render(<TradeShareCard card={model} />);
  const lines = container.querySelectorAll('line[stroke-opacity="0.6"]');
  const labels = [...container.querySelectorAll('div')]
    .filter((div) => div.children.length === 0 && /^−?\d+$/u.test(div.textContent ?? ''))
    .map(({ textContent }) => textContent);
  return { lines: lines.length, labels };
};

describe('share card gridlines', () => {
  it('labels every gridline it draws', () => {
    const { lines, labels } = gridValues(card([10, 60, 100], [5, 20, 30]));
    expect(lines).toBeGreaterThan(0);
    expect(labels).toHaveLength(lines);
  });

  it('leaves out a gridline whose label both lines crowd out', () => {
    // Both lines start and end on the only gridline, 0, so neither edge has room for its label.
    const { lines, labels } = gridValues(card([0, 40, 0], [0, -40, 0]));
    expect(lines).toBe(0);
    expect(labels).toHaveLength(0);
  });
});
