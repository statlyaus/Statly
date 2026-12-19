import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import type { ReactElement } from 'react';

import { CompView } from '@/components/tipping/CompView';
import { loginRedirectPath } from '@/lib/safeRedirect';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { loadTippingCompView } from '@/server/tipping/readModels';

export const metadata: Metadata = { title: 'Tipping comp' };
export const dynamic = 'force-dynamic';

export default async function TippingCompPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const { id } = await params;
  const query = await searchParams;
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(loginRedirectPath(`/tipping/comps/${id}`, query));
  const { round } = query;
  const view = await loadTippingCompView({
    userId,
    compId: id,
    round: typeof round === 'string' && /^\d{1,2}$/.test(round) ? Number(round) : undefined,
  });
  // Not a member reads the same as no comp, so a guessed id reveals nothing.
  if (!view) notFound();
  return <CompView view={view} />;
}
