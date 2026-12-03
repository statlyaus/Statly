import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CameronTimeline } from '@/components/aflStories/CameronTimeline';
import { ClubChainsPage } from '@/components/aflTradeStory/ClubChainsPage';
import { TradeMarketHero } from '@/components/aflTradesHome/TradeMarketHero';
import type { AflTradeClubChainTrade } from '@/server/aflTradeIntelligence/valuation/clubTradeChains';

// Screen reader pass, 2026-12-02: what a listener hears on the story band, the home hero and a
// club page.
describe('the Cameron story band', () => {
  const links = () => {
    render(<CameronTimeline base="/afl/stories/jeremy-cameron" hint="Pick a year" />);
    return within(screen.getByRole('navigation', { name: 'The story, year by year' })).getAllByRole(
      'link'
    );
  };

  it('names each stop once, by what happened and when, with no arrows or chapter tags', () => {
    const all = links();
    const spoken = [
      'Dartmoor, 2010',
      'Giants orange, 2012',
      'Coleman Medal, 2019',
      'The trade, 2020',
      'New stripes, 2021',
      'Best & fairest, 2022',
      'Premiers, 24 September 2022',
    ];
    expect(all).toHaveLength(spoken.length);
    all.forEach((link, index) => expect(link).toHaveAccessibleName(spoken[index]));
  });

  it('gives each link its accessible name and keeps the words as its description', () => {
    const [dartmoor] = links();
    expect(dartmoor).toHaveAccessibleName('Dartmoor, 2010');
    expect(dartmoor).toHaveAccessibleDescription('Town of about 150. Signed by GWS at 17.');
    expect(dartmoor).toHaveAttribute('href', '/afl/stories/jeremy-cameron#ch1');
  });

  it('shows a different chapter tag on every stop, so the eye never meets two "Ch. 2"s', () => {
    links();
    const tags = [...document.querySelectorAll('.sc-line-chapter')].map((tag) => tag.textContent);
    expect(tags).toEqual([
      'Ch. 1',
      'Ch. 2',
      'Ch. 2, cont.',
      'Ch. 3: the break',
      'Ch. 4',
      'Ch. 5',
      'Ch. 6',
    ]);
  });

  it('hides the chapter tag, the read arrow and the hint arrow from readers', () => {
    links();
    for (const text of ['Ch. 1', 'Read →', '~', '↓']) {
      for (const node of screen.getAllByText(text, { exact: true })) {
        expect(node.closest('[aria-hidden="true"]')).not.toBeNull();
      }
    }
  });
});

describe('the home hero', () => {
  it('hides its art, so the heading is the first thing a listener hears', () => {
    render(<TradeMarketHero headingId="hero" />);
    expect(screen.queryAllByRole('img')).toEqual([]);
    for (const image of document.querySelectorAll('img')) {
      expect(image).toHaveAttribute('alt', '');
      expect(image.closest('[aria-hidden="true"]')).not.toBeNull();
    }
    expect(
      screen.getByRole('heading', { level: 1, name: 'Every October, footy goes to market.' })
    ).toBeInTheDocument();
  });
});

describe('a club page', () => {
  const trade = (tradeId: string, year: number): AflTradeClubChainTrade => ({
    tradeId,
    year,
    withClubs: ['Geelong'],
    net: 1,
    provisional: false,
    projected: false,
  });
  const chain = (trades: AflTradeClubChainTrade[]) => ({
    trades,
    net: 2,
    provisional: false,
    projected: false,
  });

  it('prints one year for a chain that starts and ends in it, and a range otherwise', () => {
    render(
      <ClubChainsPage
        model={{
          source: { kind: 'sample', label: 'Sample data' },
          chains: {
            clubId: 'club:wce',
            clubName: 'West Coast',
            chains: [
              chain([trade('a', 2024), trade('b', 2024)]),
              chain([trade('c', 2021), trade('d', 2023)]),
            ],
            standalone: [],
            throughSeason: 2025,
          },
        }}
      />
    );
    expect(screen.getByText('2 trades, 2024')).toBeInTheDocument();
    expect(screen.getByText('2 trades, 2021–2023')).toBeInTheDocument();
    expect(screen.queryByText(/2024–2024/u)).toBeNull();
  });
});
