import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { isDevelopmentToolsEnabled } from '@/server/developmentTools';

import { EmptyStatePrototype } from './EmptyStatePrototype';

// PROTOTYPE (ticket 14b): three motions for the Sherrin in an empty state, switchable via
// `?variant=A|B|C`. Throwaway; lives on branch prototype/empty-state-sherrin, never on main.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Empty state prototype | Statly',
  robots: { index: false, follow: false },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ variant?: string }>;
}) {
  if (!isDevelopmentToolsEnabled()) notFound();
  const { variant } = await searchParams;
  return <EmptyStatePrototype variant={variant === 'B' || variant === 'C' ? variant : 'A'} />;
}
