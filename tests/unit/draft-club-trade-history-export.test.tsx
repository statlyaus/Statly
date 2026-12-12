import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DraftClubTradeHistory } from '@/components/draft/DraftClubTradeHistory';

const ref = {
  tradeId: '2025-001',
  year: 2025,
  seqInYear: 1,
  title: 'Carlton and Essendon swap picks',
  clubSlug: 'carlton',
  clubName: 'Carlton',
  assetsRaw: 'Pick 10',
  expected: null,
  actual: null,
};

describe('DraftClubTradeHistory export link', () => {
  it('names the year it exports and links to that year', () => {
    render(
      <DraftClubTradeHistory clubSlug="carlton" clubName="Carlton" refs={[ref]} exportYear={2025} />
    );

    const link = screen.getByRole('link', { name: 'Export 2025 CSV' });
    expect(link).toHaveAttribute('href', '/api/draft-trades/export?club=carlton&year=2025');
  });

  it('offers no export when there is no year to export', () => {
    render(
      <DraftClubTradeHistory clubSlug="carlton" clubName="Carlton" refs={[]} exportYear={null} />
    );

    expect(screen.queryByRole('link', { name: /export/i })).not.toBeInTheDocument();
  });
});
