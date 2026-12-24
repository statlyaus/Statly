'use client';

import Link from 'next/link';

import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { useMastheadBrand } from './useMastheadBrand';

/**
 * The logo in the Fantasy and Tipping front page headers. It stays away until the masthead's giant
 * wordmark has scrolled behind the header, and keeps its space so nothing beside it moves.
 */
export function ProductHeaderBrand({
  href,
  product,
}: {
  readonly href: string;
  readonly product: 'Fantasy' | 'Tipping';
}) {
  const { ref, brand } = useMastheadBrand(product);

  return (
    <div
      ref={ref}
      data-brand={brand}
      className={cn(
        'flex min-w-0 items-center transition-[opacity,visibility] duration-200 ease-out',
        brand === 'hidden' && 'invisible opacity-0'
      )}
    >
      <Link
        href={href}
        aria-label={`Statly ${product} home`}
        className={`inline-flex min-h-11 shrink-0 items-center ${focusOutline}`}
      >
        <StatlyWordmark className="mr-4 py-3" />
      </Link>
    </div>
  );
}
