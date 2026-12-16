import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import type { ReactElement } from 'react';

import { CompsHub } from '@/components/tipping/CompsHub';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { loadMyTippingComps } from '@/server/tipping/readModels';

export const metadata: Metadata = { title: 'Tipping comps' };
export const dynamic = 'force-dynamic';

export default async function TippingCompsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<ReactElement> {
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect('/login?next=%2Ftipping%2Fcomps');
  const { code } = await searchParams;
  const [comps, user] = await Promise.all([
    loadMyTippingComps({ userId }),
    prisma.user.findUnique({ where: { id: userId }, select: { displayName: true } }),
  ]);
  return (
    <CompsHub
      comps={comps}
      initialCode={typeof code === 'string' ? code.slice(0, 16) : ''}
      initialDisplayName={user?.displayName ?? ''}
    />
  );
}
