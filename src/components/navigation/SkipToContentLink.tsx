import type { ReactElement, ReactNode } from 'react';

export function SkipToContentLink({
  href = '#main-content',
  children = 'Skip to content',
}: {
  readonly href?: string;
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <a
      href={href}
      className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-cut focus:border focus:border-border focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus-visible:outline-[3px] focus-visible:outline-dashed focus-visible:outline-brand-bar-foreground focus-visible:outline-offset-4"
    >
      {children}
    </a>
  );
}
