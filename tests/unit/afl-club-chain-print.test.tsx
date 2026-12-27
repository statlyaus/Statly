import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ChainTrack } from '@/components/aflClubTrades/ChainTrack';
import type { ClubChain, ClubTrade } from '@/components/aflClubTrades/clubTradesModel';

/** Only what the track reads: ids, years, the other clubs and the links between trades. */
function track(count: number) {
  const ids = Array.from({ length: count }, (_, at) => `trade-${at}`);
  const steps = ids.map((id) => ({ id, year: 2024, clubs: [{ name: 'Geelong' }] }));
  const chain = {
    tradeIds: ids,
    links: ids.slice(1).map((to, at) => ({ from: ids[at], to, got: [], gave: [] })),
  };
  const { container } = render(
    <ChainTrack
      chain={chain as unknown as ClubChain}
      steps={steps as unknown as ClubTrade[]}
      step={0}
      onStep={() => {}}
    />
  );
  return {
    box: container.firstElementChild!,
    links: container.querySelector('svg')!,
    row: container.querySelector('ol')!,
    fullName: [...container.querySelectorAll('span')].find(
      ({ textContent }) => textContent === 'Geelong '
    )!,
    jumper: container.querySelector('img')!,
  };
}

describe('a chain of trades on paper', () => {
  it('prints a short chain as it is on screen', () => {
    const { links, row, fullName } = track(6);
    expect(links).not.toHaveClass('print:hidden');
    expect(row).not.toHaveClass('print:flex-wrap');
    expect(fullName).not.toHaveClass('print:hidden');
  });

  it('prints a longer chain small, in one row that keeps its links', () => {
    const { box, links, row, fullName } = track(13);
    expect(box).toHaveClass('print:overflow-visible');
    expect(box.firstElementChild).toHaveClass('print:min-w-0');
    expect(links).not.toHaveClass('print:hidden');
    expect(row).not.toHaveClass('print:flex-wrap');
    expect(fullName).toHaveClass('print:hidden');
  });

  it('wraps the longest chains, and leaves out links that would point off the row', () => {
    const { links, row } = track(14);
    expect(links).toHaveClass('print:hidden');
    expect(row).toHaveClass('print:flex-wrap');
  });

  it('loads its jumpers with the page but last, so a print from the top has them', () => {
    const { jumper } = track(2);
    expect(jumper).toHaveAttribute('loading', 'eager');
    expect(jumper).toHaveAttribute('fetchpriority', 'low');
  });
});
