'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Parallel route slots stay mounted across soft navigations when no sibling route matches them.
 * Keeping this check client-side clears the home-only games strip immediately when navigating from
 * `/` to `/afl` or `/fixture`, without adding a root-level catch-all that would hijack other route
 * groups.
 */
export function HomeOnlyStrip({ children }: { readonly children: ReactNode }) {
  const pathname = usePathname();
  return pathname === '/' ? children : null;
}
