import type { Metadata } from 'next';
import type { ReactNode } from 'react';

export const metadata: Metadata = { title: 'Draft room | Statly' };

export default function DraftRoomLayout({ children }: { readonly children: ReactNode }) {
  return children;
}
