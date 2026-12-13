import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Draft history | Statly' };

export default function DraftHistoryLayout({ children }: { readonly children: ReactNode }) {
  return children;
}
