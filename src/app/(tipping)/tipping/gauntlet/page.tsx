import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import type { ReactElement } from 'react';

import { GauntletBoard } from '@/components/tipping/GauntletBoard';
import { loginRedirectPath } from '@/lib/safeRedirect';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { loadGauntletView } from '@/server/tipping/gauntlet';

export const metadata: Metadata = { title: 'The Gauntlet' };
export const dynamic = 'force-dynamic';

function wholeNumber(value: string | string[] | undefined): number | undefined {
  return typeof value === 'string' && /^\d{1,4}$/.test(value) ? Number(value) : undefined;
}

export default async function TippingGauntletPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const params = await searchParams;
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(loginRedirectPath('/tipping/gauntlet', params));
  const view = await loadGauntletView({
    userId,
    season: wholeNumber(params.season),
    round: wholeNumber(params.round),
  });
  if (!view) notFound();
  return <GauntletBoard key={`${view.season}-${view.round}`} initialView={view} />;
}
