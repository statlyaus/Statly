import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import type { ReactElement } from 'react';

import { TipSheet } from '@/components/tipping/TipSheet';
import { loginRedirectPath } from '@/lib/safeRedirect';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { loadGauntletCard } from '@/server/tipping/gauntlet';
import { loadMyTippingComps, loadTippingRound } from '@/server/tipping/readModels';
import { tipRemindersOn } from '@/server/tipping/tipReminders';

export const metadata: Metadata = { title: 'My tips' };
export const dynamic = 'force-dynamic';

function wholeNumber(value: string | string[] | undefined): number | undefined {
  return typeof value === 'string' && /^\d{1,4}$/.test(value) ? Number(value) : undefined;
}

export default async function TippingPlayPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const params = await searchParams;
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(loginRedirectPath('/tipping/play', params));
  const season = wholeNumber(params.season);
  const round = wholeNumber(params.round);
  const compId = typeof params.comp === 'string' && params.comp ? params.comp : undefined;
  const [view, comps, gauntlet, remindersOn] = await Promise.all([
    loadTippingRound({ userId, season, round, compId }),
    loadMyTippingComps({ userId }),
    loadGauntletCard({ userId, season }).catch(() => null),
    tipRemindersOn(userId),
  ]);
  // A comp the player left, or that went back to their usual tips in another tab.
  if (!view && compId) redirect('/tipping/play?usual=1');
  if (!view) notFound();
  // Keyed by round and comp so moving between them starts a fresh sheet.
  return (
    <TipSheet
      key={`${view.season}-${view.round}-${view.comp?.id ?? ''}`}
      initialView={view}
      comps={comps}
      gauntlet={gauntlet}
      remindersOn={remindersOn}
      sentToUsual={params.usual === '1'}
    />
  );
}
