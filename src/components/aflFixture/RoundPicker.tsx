'use client';

import Link from 'next/link';
import { useEffect, useRef, type ReactElement } from 'react';

import { focusInset } from '@/components/ui/controlStyles';
import { roundLabel } from '@/components/tipping/tippingFormat';
import { cn } from '@/lib/utils';

/** Every round of the season in one row, which scrolls sideways where it does not fit. */
export function RoundPicker({
  rounds,
  selected,
}: {
  readonly rounds: readonly number[];
  readonly selected: number;
}): ReactElement {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const current = list.current?.querySelector<HTMLElement>('[aria-current]');
    if (!list.current || !current) return;
    list.current.scrollLeft =
      current.offsetLeft - (list.current.clientWidth - current.offsetWidth) / 2;
  }, [selected]);

  return (
    <nav aria-label="Rounds">
      <ul
        ref={list}
        className="relative flex overflow-x-auto border-b border-foreground [scrollbar-width:none]"
      >
        {rounds.map((round) => (
          <li key={round} className="min-w-11 flex-1 md:min-w-6">
            <Link
              href={`/fixture?round=${round}`}
              scroll={false}
              aria-label={roundLabel(round)}
              aria-current={round === selected ? 'page' : undefined}
              className={cn(
                'flex h-11 items-center justify-center font-display text-sm tabular-nums',
                focusInset,
                round === selected
                  ? 'ground-sun bg-background font-extrabold text-foreground'
                  : 'font-medium text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              {round === 0 ? 'OR' : round}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
