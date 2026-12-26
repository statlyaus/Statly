import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { headers } from 'next/headers';

import { leagueInviteMetadata } from '@/app/inviteMetadata';

export async function generateMetadata(): Promise<Metadata> {
  // The page is a client component and a layout gets no `searchParams`, so the code comes from the
  // request path the proxy passes on.
  const requestPath = (await headers()).get('x-statly-request-path') ?? '';
  return leagueInviteMetadata(new URLSearchParams(requestPath.split('?')[1]).get('code'));
}

export default function JoinLeagueLayout({ children }: { readonly children: ReactNode }) {
  return children;
}
