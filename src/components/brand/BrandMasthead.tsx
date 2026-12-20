import type { ReactElement, ReactNode } from 'react';

import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { cn } from '@/lib/utils';

/**
 * Shared cobalt masthead carrying the MCG line drawing behind the giant Statly wordmark.
 * Used across Statly Home, the AFL Trades hub, Fantasy landing, and Tipping landing so brand
 * framing, responsive MCG cropping, and spacing stay consistent across every surface.
 */
export function BrandMasthead({
  ariaLabel,
  ariaLabelledBy,
  compact = false,
  children,
}: {
  readonly ariaLabel?: string;
  readonly ariaLabelledBy?: string;
  readonly compact?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      data-illustration
      className="ground-cobalt relative overflow-hidden"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG cropped by CSS */}
      <img
        src="/brand/masthead-mcg.svg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-bottom sm:block"
      />
      <div
        className={cn(
          'relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-10',
          compact ? 'grid gap-4 py-8' : 'pb-12 pt-8 sm:pb-16 sm:pt-10 lg:pb-20'
        )}
      >
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG cropped by CSS */}
          <img
            src="/brand/masthead-mcg.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 bottom-0 -left-4 -right-4 h-[calc(100%+2rem)] w-[calc(100%+2rem)] max-w-none object-cover object-right-bottom sm:hidden"
          />
          <p className="relative m-0 justify-self-start pt-[0.3em]">
            <StatlyWordmark size="mast" className="mb-[0.12em] -ml-[0.034em]" />
          </p>
        </div>
        {children}
      </div>
    </section>
  );
}
