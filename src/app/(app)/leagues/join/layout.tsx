import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Join a league',
};

export default function JoinLeagueLayout({ children }: { readonly children: ReactNode }) {
  return children;
}
