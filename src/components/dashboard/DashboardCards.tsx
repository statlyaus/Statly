'use client';

import type React from 'react';
import { useState } from 'react';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

import { DisclosureChevron } from '@/components/ui/Disclosure';
import { buttonStyles, focusInset } from '@/components/ui/controlStyles';

import type { NeedsYouItem } from './dashboardModel';
import { TeamJumper } from './TeamJumper';

// The rows and footers here fill their card edge to edge inside `overflow-hidden`, so a ring outside
// them was cut off: it sits inside instead.
export const focusRing = focusInset;

export function RailSection({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="overflow-hidden rounded-cut bg-card">
      <h2 id={id} className="heading-card border-b border-border px-4 py-3 text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

const STRIP_PREVIEW = 3;

/** The jobs waiting on you across every league, side by side above the league cards. */
export function NeedsYouStrip({ items }: { items: NeedsYouItem[] }) {
  const [expanded, setExpanded] = useState(false);
  if (items.length === 0) return null;
  const visible = expanded ? items : items.slice(0, STRIP_PREVIEW);
  const hidden = items.length - STRIP_PREVIEW;

  return (
    <section aria-labelledby="needs-you-heading" className="overflow-hidden rounded-cut bg-card">
      <h2 id="needs-you-heading" className="sr-only">
        Needs you now
      </h2>
      {/* The hairlines are the list showing through its gaps, so a short last row still fills up. */}
      <ul id="needs-you-list" className="flex flex-wrap gap-px bg-border">
        {visible.map((item) => (
          <li key={item.key} className="grow basis-full bg-card md:basis-[30%]">
            <Link
              href={item.href}
              className={`flex h-full min-h-16 items-center gap-3 px-5 py-3 hover:bg-muted ${focusRing}`}
            >
              <TeamJumper team={item.league} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block font-display text-sm font-bold text-foreground">
                  {item.title}
                </span>
                <span className="block break-words text-xs text-muted-foreground">
                  {item.league.leagueName}
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-primary" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
      {hidden > 0 ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls="needs-you-list"
          onClick={() => setExpanded((value) => !value)}
          className={`flex min-h-11 w-full items-center justify-center gap-1.5 border-t border-border text-sm font-semibold text-foreground hover:bg-muted ${focusRing}`}
        >
          <DisclosureChevron open={expanded} />
          {expanded ? 'Show fewer tasks' : `Show ${hidden} more ${hidden === 1 ? 'task' : 'tasks'}`}
        </button>
      ) : null}
    </section>
  );
}

export function SecondaryLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={buttonStyles()}>
      {children}
    </Link>
  );
}
