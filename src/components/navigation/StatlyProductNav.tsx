import type { ReactElement } from 'react';
import Link from 'next/link';

import StatlyIcon from '@/components/ui/StatlyIcon';
import { badgeStyles, focusInset, menuItemStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import {
  getStatlyProductHref,
  STATLY_HOME_PRODUCT,
  STATLY_PRODUCTS,
  type StatlyProduct,
  type StatlyProductId,
} from './statlyProducts';
import { TabText } from './TabText';

/** The product's icon on a square of its colour, so the menu shows which colour is which. */
function ProductBadge({ product }: { readonly product: StatlyProduct }): ReactElement {
  return (
    <span className={cn('inline-flex size-9 shrink-0 items-center justify-center', product.ground)}>
      <StatlyIcon name={product.icon} className="size-5" />
    </span>
  );
}

/**
 * The row of Statly links above the Fantasy and Tipping headers, so the way back to statly.com.au
 * and AFL Trades is always in view. Same labels as the public site's tabs. It scrolls away; the
 * header below it sticks.
 */
export function StatlyProductBar({
  current,
  currentHref,
  className,
}: {
  readonly current: 'fantasy' | 'tipping';
  readonly currentHref?: string;
  /** Width and side padding, to line up with the header below. */
  readonly className?: string;
}): ReactElement {
  return (
    <nav
      aria-label="Statly"
      className={cn(
        current === 'fantasy' ? 'ground-red' : 'ground-sun',
        'border-b border-border print:hidden'
      )}
    >
      <div
        className={cn(
          'mx-auto flex w-full max-w-6xl gap-1 overflow-x-auto px-4 sm:gap-3 sm:px-6 lg:px-10',
          className
        )}
      >
        {[STATLY_HOME_PRODUCT, ...STATLY_PRODUCTS].map((product) => {
          const isCurrent = product.id === current;
          return (
            <Link
              key={product.id}
              href={getStatlyProductHref(product.id, current, { currentHref })}
              aria-current={isCurrent ? 'true' : undefined}
              className={cn(
                'relative inline-flex min-h-11 shrink-0 items-center px-2 text-sm transition first:-ml-2',
                focusInset,
                isCurrent
                  ? 'font-bold text-foreground'
                  : 'font-semibold text-muted-foreground hover:text-foreground'
              )}
            >
              <TabText text={product.id === 'home' ? 'Home' : product.name} />
              {isCurrent ? (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-2 bottom-0 h-[3px] bg-foreground"
                />
              ) : null}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

/** Mobile drawer section listing every Statly product for one-tap switching. */
export function StatlyProductList({
  current,
  currentHref,
  onSelect,
}: {
  readonly current: StatlyProductId;
  readonly currentHref?: string;
  readonly onSelect?: () => void;
}): ReactElement {
  return (
    <div className="border border-border bg-card p-2">
      <p className="px-3 pt-2 text-xs font-semibold text-muted-foreground">Statly products</p>
      <div className="mt-2 space-y-1">
        {STATLY_PRODUCTS.map((product) => {
          const isCurrent = product.id === current;
          const href = getStatlyProductHref(product.id, current, { currentHref });
          return (
            <Link
              key={product.id}
              href={href}
              onClick={onSelect}
              aria-current={isCurrent ? 'page' : undefined}
              className={cn(
                menuItemStyles(),
                'items-start gap-3 py-2.5',
                isCurrent ? 'bg-muted text-foreground' : 'text-muted-foreground'
              )}
            >
              <ProductBadge product={product} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <span>{product.name}</span>
                  {isCurrent ? (
                    <span className={badgeStyles({ tone: 'brand', size: 'sm' })}>Here</span>
                  ) : null}
                </span>
                <span className="mt-0.5 block font-sans text-xs leading-5 text-muted-foreground">
                  {product.description}
                </span>
              </span>
            </Link>
          );
        })}
        <Link
          href={getStatlyProductHref('home', current, { currentHref })}
          onClick={onSelect}
          aria-current={current === 'home' ? 'page' : undefined}
          className={cn(
            'flex min-h-11 items-center gap-3 px-3 py-2.5 text-sm font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground',
            focusInset
          )}
        >
          <StatlyIcon name={STATLY_HOME_PRODUCT.icon} className="size-5 shrink-0" />
          <span>{STATLY_HOME_PRODUCT.name}</span>
        </Link>
      </div>
    </div>
  );
}
