'use client';

import Link from 'next/link';
import { useEffect, useRef, type ReactElement } from 'react';

import { chipStyles } from '@/components/ui/controlStyles';
import { roundLabel } from '@/components/tipping/tippingFormat';
import { cn } from '@/lib/utils';

/** Every round of the season. One sideways row on phones, opened at the round being shown. */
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
        className="relative -mx-4 flex gap-2 overflow-x-auto px-4 py-2 [scrollbar-width:thin] sm:mx-0 sm:grid sm:grid-cols-12 sm:overflow-visible sm:px-0"
      >
        {rounds.map((round) => (
          <li key={round} className="flex-none">
            <Link
              href={`/fixture?round=${round}`}
              scroll={false}
              aria-label={roundLabel(round)}
              aria-current={round === selected ? 'page' : undefined}
              className={cn(
                chipStyles({ picked: round === selected }),
                'w-full min-w-11 justify-center px-2 tabular-nums'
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
