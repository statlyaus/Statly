import '@testing-library/jest-dom/vitest';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DraftClubTradeHistory } from '@/components/draft/DraftClubTradeHistory';
import { DraftTradeDetail, type DraftTradeDetailView } from '@/components/draft/DraftTradeDetail';
import type { DraftClubTradeRefRow } from '@/lib/draftTrades/contracts';
import {
  AFL_TRADE_PUBLIC_VALUE_SCOPE,
  aflTradePrePublicationValueReadService,
} from '@/server/aflTradeIntelligence/publication/prePublicationValueReadService';

const detail: DraftTradeDetailView = {
  trade: {
    tradeId: 'fixture-trade-1',
    year: 2025,
    seqInYear: 1,
    title: 'Fabricated AFL trade',
    clubNames: ['Fabricated Club A'],
  },
  parties: [
    {
      id: 'fixture-party-1',
      clubName: 'Fabricated Club A',
      assetsRaw: 'Fabricated player and pick',
      rowOrder: 1,
      expected: 0,
      actual: null,
    },
  ],
  assets: [
    {
      id: 'fixture-asset-1',
      assetIndex: 0,
      clubName: 'Fabricated Club A',
      assetType: 'player',
      assetText: 'Fabricated player',
      playerName: 'Fabricated Player',
      draftedPlayer: null,
      games: null,
    },
  ],
};

const clubTradeRefs: DraftClubTradeRefRow[] = [
  {
    tradeId: 'fixture-trade-1',
    year: 2025,
    seqInYear: 1,
    title: 'Fabricated AFL trade',
    clubSlug: 'fabricated-club-a',
    clubName: 'Fabricated Club A',
    assetsRaw: '',
    expected: 0,
    actual: null,
  },
];

function expectDocumentOrder(first: Element, second: Element) {
  expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
}

describe('AFL trade-intelligence public product', () => {
  it.each(['full', 'inline'] as const)(
    'keeps identity, unavailable value, and the parties in order in %s detail mode',
    async (mode) => {
      const valueAnalysis = await aflTradePrePublicationValueReadService.detail({
        scopeKey: AFL_TRADE_PUBLIC_VALUE_SCOPE,
        tradeId: detail.trade.tradeId,
        requestedViews: ['at_trade', 'realized', 'remaining', 'current'],
      });
      const { container } = render(
        <DraftTradeDetail detail={detail} mode={mode} valueAnalysis={valueAnalysis} />
      );

      const summary = container.querySelector('#trade-detail-summary');
      const parties = container.querySelector('#trade-detail-parties');

      expect(summary).not.toBeNull();
      expect(parties).not.toBeNull();
      if (mode === 'full') {
        const availability = screen.getByRole('region', {
          name: 'Current outcome trade value status',
        });
        expectDocumentOrder(summary!, availability);
        expectDocumentOrder(availability, parties!);
        expect(
          screen.getByRole('heading', { level: 3, name: 'Trade value not calculated' })
        ).toBeVisible();
        const partyTable = screen.getByRole('table', {
          name: 'Trade parties',
        });
        expect(
          within(partyTable)
            .getAllByRole('columnheader')
            .map((header) => header.textContent)
        ).toEqual(['Club', 'Assets (raw)']);
        const partyRow = within(partyTable).getByRole('row', { name: /Fabricated Club A/ });
        expect(within(partyRow).getByText('Fabricated player and pick')).toBeVisible();
      } else {
        expectDocumentOrder(summary!, parties!);
        expect(screen.queryByRole('region', { name: /trade value status/i })).toBeNull();
        expect(screen.queryByRole('table', { name: 'Trade parties' })).toBeNull();
      }

      expect(screen.queryByText(/grade/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/legacy/i)).not.toBeInTheDocument();

      const compactPartyList = screen.getByRole('list', {
        name: 'Trade parties',
      });
      const compactParty = within(compactPartyList).getByRole('listitem', {
        name: /Fabricated Club A/,
      });
      expect(within(compactParty).getByText('Fabricated player and pick')).toBeVisible();
    }
  );

  it('shows each trade and its return across mobile and desktop club history, with no grades', () => {
    render(
      <DraftClubTradeHistory
        clubSlug="fabricated-club-a"
        clubName="Fabricated Club A"
        refs={clubTradeRefs}
        exportYear={2025}
      />
    );

    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Year',
      '#',
      'Trade',
      'Club return (raw)',
    ]);
    expect(screen.queryByText(/grade/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/No raw club return recorded/).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/legacy/i)).not.toBeInTheDocument();
  });
});
