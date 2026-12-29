import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listYears: vi.fn(),
  listByYear: vi.fn(),
  getById: vi.fn(),
  listRefsByClub: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('not found');
  }),
}));

vi.mock('@/lib/draftTrades/read', () => ({
  listDraftTradeYears: mocks.listYears,
  listDraftTradesByYear: mocks.listByYear,
  getDraftTradeById: mocks.getById,
  listDraftTradeRefsByClub: mocks.listRefsByClub,
}));

vi.mock('@/components/draft/DraftTradesExplorer', () => ({
  DraftTradesExplorer: ({ trades }: { trades: Array<{ tradeId: string }> }) => (
    <div data-testid="explorer">{trades.map(({ tradeId }) => tradeId).join(',')}</div>
  ),
}));

vi.mock('@/components/draft/DraftTradeDetail', () => ({
  DraftTradeDetail: ({ detail }: { detail: { trade: { tradeId: string } } }) => (
    <div data-testid="detail">{detail.trade.tradeId}</div>
  ),
}));

vi.mock('@/components/draft/DraftClubTradeHistory', () => ({
  DraftClubTradeHistory: ({ refs }: { refs: Array<{ tradeId: string }> }) => (
    <div data-testid="club">{refs.map(({ tradeId }) => tradeId).join(',')}</div>
  ),
}));

import DraftTradesPage from '../../src/app/(public)/draft/trades/page';
import DraftTradeDetailPage from '../../src/app/(public)/draft/trades/[tradeId]/page';
import DraftClubDetailPage from '../../src/app/(public)/draft/clubs/[clubSlug]/page';

describe('public draft trade pages show the reviewed records', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('trade explorer renders the trades', async () => {
    mocks.listYears.mockResolvedValue([2025]);
    mocks.listByYear.mockResolvedValue([{ tradeId: 'trade-1' }]);

    render(await DraftTradesPage({ searchParams: Promise.resolve({}) }));

    expect(screen.getByTestId('explorer')).toHaveTextContent('trade-1');
    expect(screen.queryByText(/could not be loaded/i)).not.toBeInTheDocument();
  });

  it('trade detail renders the record', async () => {
    mocks.getById.mockResolvedValue({ trade: { tradeId: 'trade-1' }, parties: [], assets: [] });

    render(await DraftTradeDetailPage({ params: Promise.resolve({ tradeId: 'trade-1' }) }));

    expect(screen.getByTestId('detail')).toHaveTextContent('trade-1');
  });

  it('club history renders the trades', async () => {
    mocks.listRefsByClub.mockResolvedValue([
      { tradeId: 'trade-1', clubName: 'Carlton', year: 2025 },
    ]);

    render(await DraftClubDetailPage({ params: Promise.resolve({ clubSlug: 'carlton' }) }));

    expect(screen.getByTestId('club')).toHaveTextContent('trade-1');
  });
});
