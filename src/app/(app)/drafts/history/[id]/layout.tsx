import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: 'Draft recap',
};

export default function DraftRecapLayout({ children }: { readonly children: ReactNode }) {
  return children;
}
