import type { ReactElement, ReactNode } from 'react';

import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { cn } from '@/lib/utils';

export type BrandMastheadVariant = 'cobalt' | 'red' | 'sun';

const MASTHEAD_VARIANTS: Record<
  BrandMastheadVariant,
  { readonly groundClass: string; readonly illustrationSrc: string }
> = {
  cobalt: {
    groundClass: 'ground-cobalt',
    illustrationSrc: '/brand/masthead-mcg.svg',
  },
  red: {
    groundClass: 'ground-red',
    illustrationSrc: '/brand/masthead-mcg-red.svg',
  },
  sun: {
    groundClass: 'ground-sun',
    illustrationSrc: '/brand/masthead-mcg-sun.svg',
  },
};

/**
 * Shared masthead carrying the MCG line drawing behind the giant Statly wordmark.
 * Used across Statly Home, the AFL Trades hub, Fantasy landing, and Tipping landing so brand
 * framing, responsive MCG cropping, and spacing stay consistent across every surface. The drawing
 * hangs off the right edge, so the stadium stays whole and clear of the words: from xl it fills the
 * masthead, and below that it sits behind the wordmark only.
 */
export function BrandMasthead({
  ariaLabel,
  ariaLabelledBy,
  compact = false,
  lowered = false,
  variant = 'cobalt',
  illustrationSrc,
  illustrationClassName,
  children,
}: {
  readonly ariaLabel?: string;
  readonly ariaLabelledBy?: string;
  readonly compact?: boolean;
  /** More room above the wordmark, for a page with something between the bar and the masthead. */
  readonly lowered?: boolean;
  readonly variant?: BrandMastheadVariant;
  /** Optional product-specific masthead line drawing replacing the default MCG scene. */
  readonly illustrationSrc?: string;
  /** Optional extra utility classes for the decorative masthead drawing (for example opacity). */
  readonly illustrationClassName?: string;
  readonly children: ReactNode;
}): ReactElement {
  const { groundClass, illustrationSrc: defaultIllustrationSrc } = MASTHEAD_VARIANTS[variant];
  const resolvedIllustrationSrc = illustrationSrc ?? defaultIllustrationSrc;

  return (
    <section
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      data-illustration
      className={cn(groundClass, 'relative overflow-hidden')}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative artwork cropped by CSS */}
      <img
        src={resolvedIllustrationSrc}
        alt=""
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-right-bottom xl:block',
          illustrationClassName
        )}
      />
      <div
        className={cn(
          'relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-10',
          compact ? 'grid gap-4 py-8' : 'pb-12 pt-8 sm:pb-16 sm:pt-10 lg:pb-20',
          lowered && 'pt-16 sm:pt-24'
        )}
      >
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative artwork cropped by CSS */}
          <img
            src={resolvedIllustrationSrc}
            alt=""
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute -top-8 left-1/2 h-[calc(100%+2rem)] w-screen max-w-none -translate-x-1/2 object-cover object-right-bottom xl:hidden',
              illustrationClassName
            )}
          />
          <p data-masthead-wordmark="" className="relative m-0 justify-self-start pt-[0.3em]">
            <StatlyWordmark size="mast" className="mb-[0.12em] -ml-[0.034em]" />
          </p>
        </div>
        {children}
      </div>
    </section>
  );
}
