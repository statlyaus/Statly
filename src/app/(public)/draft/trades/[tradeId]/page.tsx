import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DraftTradeDetail } from '@/components/draft/DraftTradeDetail';
import { getDraftTradeById } from '@/lib/draftTrades/read';
import { parseAflTradePublicRouteParam } from '@/server/aflTradeIntelligence/runtime/publicTradeRouteParam';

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
  return <DraftTradeDetail detail={detail} />;
}
