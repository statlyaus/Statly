'use client';

import type { ReactElement } from 'react';
import Link from 'next/link';
import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';
import { ChevronDown } from 'lucide-react';

import StatlyIcon from '@/components/ui/StatlyIcon';
import {
  badgeStyles,
  buttonStyles,
  floatingStyles,
  focusInset,
  menuItemStyles,
} from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import {
  getStatlyProductHref,
  STATLY_HOME_PRODUCT,
  STATLY_PRODUCTS,
  type StatlyProduct,
  type StatlyProductId,
} from './statlyProducts';

/** The product's icon on a square of its colour, so the switcher shows which colour is which. */
function ProductBadge({ product }: { readonly product: StatlyProduct }): ReactElement {
  return (
    <span className={cn('inline-flex size-9 shrink-0 items-center justify-center', product.ground)}>
      <StatlyIcon name={product.icon} className="size-5" />
    </span>
  );
}

const CURRENT_LABEL: Record<StatlyProductId, string> = {
  home: 'Products',
  trades: 'AFL Trades',
  fantasy: 'Fantasy',
  tipping: 'Tipping',
};

/**
 * Compact cross-product switcher rendered beside the Statly wordmark on the cobalt bar.
 * Connects AFL Trades, Fantasy, Tipping, and Statly home from every Statly surface.
 */
export function StatlyProductSwitcher({
  current,
  currentHref,
  className,
}: {
  readonly current: StatlyProductId;
  readonly currentHref?: string;
  readonly className?: string;
}): ReactElement {
  const label = CURRENT_LABEL[current];

  return (
    <Menu as="div" className={cn('relative inline-flex items-center', className)}>
      <MenuButton
        className={cn(
          buttonStyles({ size: 'sm' }),
          'min-h-11 gap-1.5 px-2.5 hover:bg-brand-bar-hover'
        )}
      >
        <span>{label}</span>
        <span className="sr-only"> — switch Statly product</span>
        <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
      </MenuButton>

      <MenuItems
        portal
        anchor="bottom start"
        className={cn(
          floatingStyles(),
          'z-[120] w-72 origin-top-left overflow-hidden [--anchor-gap:0.5rem] focus:outline-none'
        )}
      >
        <div className="border-b border-border bg-muted px-4 py-2.5">
          <p className="font-display text-xs font-bold text-muted-foreground">Statly products</p>
        </div>
        <div className="p-2">
          {STATLY_PRODUCTS.map((product) => {
            const isCurrent = product.id === current;
            const href = getStatlyProductHref(product.id, current, { currentHref });
            return (
              <MenuItem key={product.id}>
                <Link
                  href={href}
                  aria-current={isCurrent ? 'page' : undefined}
                  className={cn(
                    menuItemStyles(),
                    'items-start gap-3 py-2.5',
                    isCurrent ? 'bg-muted font-bold' : ''
                  )}
                >
                  <ProductBadge product={product} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-foreground">
                        {product.name}
                      </span>
                      {isCurrent ? (
                        <span className={badgeStyles({ tone: 'brand', size: 'sm' })}>Here</span>
                      ) : null}
                    </span>
                    <span className="mt-0.5 block font-sans text-xs font-normal leading-snug text-muted-foreground">
                      {product.description}
                    </span>
                  </span>
                </Link>
              </MenuItem>
            );
          })}
          <MenuSeparator className="my-1.5 border-t border-border" />
          <MenuItem>
            <Link
              href={getStatlyProductHref('home', current, { currentHref })}
              aria-current={current === 'home' ? 'page' : undefined}
              className={cn(menuItemStyles(), 'gap-2.5')}
            >
              <StatlyIcon name={STATLY_HOME_PRODUCT.icon} className="size-4 shrink-0" />
              <span>{STATLY_HOME_PRODUCT.name}</span>
            </Link>
          </MenuItem>
        </div>
      </MenuItems>
    </Menu>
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
