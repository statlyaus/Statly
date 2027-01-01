'use client';

import type React from 'react';
import { useState } from 'react';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

import { DisclosureChevron } from '@/components/ui/Disclosure';
import { buttonStyles, focusInset } from '@/components/ui/controlStyles';

import type { NeedsYouItem } from './dashboardModel';

// The rows and footers here fill their card edge to edge inside `overflow-hidden`, so a ring outside
// them was cut off: it sits inside instead.
export const focusRing = focusInset;

export function RailSection({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="overflow-hidden rounded-cut border border-border bg-card"
    >
      <h2
        id={id}
        className="heading-card flex items-baseline justify-between border-b border-border px-4 py-3 text-foreground"
      >
        {title}
        {count ? (
          <span className="font-sans text-sm font-semibold tabular-nums text-muted-foreground">
            {count}
          </span>
        ) : null}
      </h2>
      {children}
    </section>
  );
}

export const RAIL_PREVIEW = 4;

export function NeedsYouRail({
  items,
  id = 'needs-you',
}: {
  items: NeedsYouItem[];
  /** Starts this list's element ids: a phone has a second copy above the league cards. */
  id?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, RAIL_PREVIEW);
  const hidden = items.length - visible.length;

  return (
    <RailSection id={`${id}-heading`} title="Needs you now" count={items.length}>
      {items.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">Nothing needs you right now.</p>
      ) : (
        <ul id={`${id}-list`} className="divide-y divide-border">
          {visible.map((item) => (
            <li key={item.key}>
              <Link
                href={item.href}
                className={`flex items-center gap-3 px-4 py-3 hover:bg-muted ${focusRing}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-balance text-sm font-semibold text-foreground">
                    {item.title}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground max-md:whitespace-normal max-md:break-words">
                    {item.leagueLabel}
                  </span>
                  {item.detail ? (
                    <span className="block text-xs text-muted-foreground">{item.detail}</span>
                  ) : null}
                </span>
                <span className="inline-flex shrink-0 items-center text-sm font-semibold text-primary">
                  {item.action}
                  <ChevronRight className="size-4" aria-hidden="true" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {items.length > RAIL_PREVIEW ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={`${id}-list`}
          onClick={() => setExpanded((value) => !value)}
          className={`flex min-h-11 w-full items-center justify-center gap-1.5 border-t border-border text-sm font-semibold text-foreground hover:bg-muted ${focusRing}`}
        >
          <DisclosureChevron open={expanded} />
          {expanded ? 'Show fewer tasks' : `Show ${hidden} more ${hidden === 1 ? 'task' : 'tasks'}`}
        </button>
      ) : null}
    </RailSection>
  );
}

export function SecondaryLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={buttonStyles()}>
      {children}
    </Link>
  );
}
