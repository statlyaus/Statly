import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Matches',
};

export default function MatchesLayout({ children }: { readonly children: ReactNode }) {
  return children;
}
