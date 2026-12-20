import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import type { ReactElement } from 'react';

import { TippingHub } from '@/components/tipping/TippingHub';
import { prisma } from '@/lib/prisma';
import { loginRedirectPath } from '@/lib/safeRedirect';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { loadMyTippingComps, loadTippingRound } from '@/server/tipping/readModels';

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

  const [round, comps, user] = await Promise.all([
    loadTippingRound({ userId }),
    loadMyTippingComps({ userId }),
    prisma.user.findUnique({ where: { id: userId }, select: { displayName: true } }),
  ]);

  return <TippingHub round={round} comps={comps} displayName={user?.displayName ?? ''} />;
}
