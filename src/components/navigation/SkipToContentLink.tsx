import type { ReactElement, ReactNode } from 'react';

import { cn } from '@/lib/utils';

export function SkipToContentLink({
  href = '#main-content',
  outlineTone = 'brand-bar',
  children = 'Skip to content',
}: {
  readonly href?: string;
  readonly outlineTone?: 'brand-bar' | 'ring';
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <a
      href={href}
      className={cn(
        'sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-cut focus:border focus:border-border focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus-visible:outline-[3px] focus-visible:outline-dashed focus-visible:outline-offset-4',
        outlineTone === 'ring'
          ? 'focus-visible:outline-ring'
          : 'focus-visible:outline-brand-bar-foreground'
      )}
    >
      {children}
    </a>
  );
}
