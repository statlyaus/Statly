import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { DraftClubTradeHistory } from '@/components/draft/DraftClubTradeHistory';
import { listDraftTradeRefsByClub } from '@/lib/draftTrades/read';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ clubSlug: string }>;
}): Promise<Metadata> {
  const { clubSlug } = await params;
  const normalizedClubSlug = clubSlug.trim().toLowerCase();
  if (!normalizedClubSlug) {
    return { title: 'AFL club trade history | Statly' };
  }
  const refs = await listDraftTradeRefsByClub(normalizedClubSlug);
  const clubName = refs[0]?.clubName;
  return {
    title: clubName ? `${clubName} trade history | Statly` : 'AFL club trade history | Statly',
  };
}

export default async function DraftClubDetailPage({
  params,
}: {
  params: Promise<{ clubSlug: string }>;
}) {
  const { clubSlug } = await params;
  const normalizedClubSlug = clubSlug.trim().toLowerCase();
  if (!normalizedClubSlug) {
    notFound();
  }

  const refs = await listDraftTradeRefsByClub(normalizedClubSlug);
  if (refs.length === 0) {
    notFound();
  }

  const clubName = refs[0]?.clubName ?? normalizedClubSlug;
  const exportYear = refs[0]?.year ?? null;

  return (
    <DraftClubTradeHistory
      clubSlug={normalizedClubSlug}
      clubName={clubName}
      refs={refs}
      exportYear={exportYear}
    />
  );
}
