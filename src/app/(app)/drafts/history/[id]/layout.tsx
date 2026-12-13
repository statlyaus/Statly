import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Draft results | Statly' };

export default function DraftHistoryDetailLayout({ children }: { readonly children: ReactNode }) {
  return children;
}
