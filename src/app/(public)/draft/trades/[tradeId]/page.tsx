import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DraftTradeDetail } from '@/components/draft/DraftTradeDetail';
import { DraftValuationUnavailableNotice } from '@/components/draft/DraftValuationUnavailableNotice';
import { getDraftTradeById } from '@/lib/draftTrades/read';
import { AFL_TRADE_PUBLIC_VALUE_SCOPE } from '@/server/aflTradeIntelligence/publication/publicationReadContracts';
import { parseAflTradePublicRouteParam } from '@/server/aflTradeIntelligence/runtime/publicTradeRouteParam';
import { getPublicAflTradeReadRuntime } from '@/server/aflTradeIntelligence/runtime/publicReadRuntime';
import { readPublicValuationOrUnavailable } from '@/server/aflTradeIntelligence/runtime/publicValuationRead';
import { AFL_TRADE_VALUATION_VIEWS } from '@/types/aflTradeIntelligence';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tradeId: string }>;
}): Promise<Metadata> {
  const { tradeId: encodedTradeId } = await params;
  const tradeId = parseAflTradePublicRouteParam(encodedTradeId);
  if (tradeId === null) {
    return { title: 'AFL trade record | Statly' };
  }
  const detail = await getDraftTradeById(tradeId);
  if (!detail) {
    return { title: 'AFL trade record | Statly' };
  }
  return {
    title: `${detail.trade.year} ${detail.trade.title} | Statly`,
  };
}

export default async function DraftTradeDetailPage({
  params,
}: {
  params: Promise<{ tradeId: string }>;
}) {
  const { tradeId: encodedTradeId } = await params;
  const tradeId = parseAflTradePublicRouteParam(encodedTradeId);
  if (tradeId === null) notFound();
  const detail = await getDraftTradeById(tradeId);
  if (!detail) {
    notFound();
  }
  const valueAnalysis = await readPublicValuationOrUnavailable('draft-trade-detail', async () => {
    const runtime = await getPublicAflTradeReadRuntime();
    return runtime.valueReadService.detail({
      scopeKey: AFL_TRADE_PUBLIC_VALUE_SCOPE,
      tradeId,
      requestedViews: [...AFL_TRADE_VALUATION_VIEWS],
    });
  });
  if (valueAnalysis === null) {
    return (
      <div className="space-y-4">
        <DraftValuationUnavailableNotice />
        <DraftTradeDetail detail={detail} />
      </div>
    );
  }

  return <DraftTradeDetail detail={detail} valueAnalysis={valueAnalysis} />;
}
