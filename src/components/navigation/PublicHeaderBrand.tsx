'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { useMastheadBrand } from './useMastheadBrand';

/** Public pages that open with `BrandMasthead`, whose giant wordmark already says where you are. */
const MASTHEAD_PATHS: ReadonlySet<string> = new Set(['/', '/afl']);

/**
 * The wordmark and divider at the start of the public bar. On a page with a masthead they stay away
 * until its giant wordmark has scrolled behind the bar, so the logo never shows twice; the Home tab
 * is the way home meanwhile. On phones the logo has its own row, and the header takes that row back
 * as a negative margin (`data-brand="revealed"`), so its arrival never moves the page.
 */
export function PublicHeaderBrand() {
  const pathname = usePathname() ?? '';
  const { ref, brand } = useMastheadBrand(MASTHEAD_PATHS.has(pathname) ? pathname : null);

  return (
    <div
      ref={ref}
      data-brand={brand}
      className={cn(
        'flex shrink-0 items-center transition-[max-width,opacity,visibility] duration-200 ease-out max-sm:h-11 max-sm:basis-full',
        brand !== 'hidden' ? 'max-w-full sm:max-w-44' : 'invisible max-w-0 opacity-0 max-sm:hidden'
      )}
    >
      <Link
        href="/"
        className={`inline-flex min-h-11 shrink-0 items-center transition hover:opacity-85 ${focusOutline}`}
        aria-label="Statly home"
      >
        <StatlyWordmark className="mr-4 py-3" />
      </Link>
      <span aria-hidden="true" className="mx-7 hidden h-6 w-px shrink-0 bg-border sm:block" />
    </div>
  );
}
