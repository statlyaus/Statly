import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import type { ReactElement } from 'react';

import { TippingHub } from '@/components/tipping/TippingHub';
import { loginRedirectPath } from '@/lib/safeRedirect';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { loadTippingHubView } from '@/server/tipping/readModels';

export const metadata: Metadata = { title: 'Hub' };
export const dynamic = 'force-dynamic';

export default async function TippingHubPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const params = await searchParams;
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(loginRedirectPath('/tipping/hub', params));

  const view = await loadTippingHubView({ userId });
  return <TippingHub round={view.round} comps={view.comps} displayName={view.displayName} />;
}
