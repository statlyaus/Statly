import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Drafts' };
import { redirect } from 'next/navigation';
import type { DraftStatus } from '@prisma/client';
import { Bot, History } from 'lucide-react';

import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles } from '@/components/ui/controlStyles';
import { RowChevron } from '@/components/ui/RowChevron';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import {
  listMemberLeagueDrafts,
  type MemberLeagueDraft,
} from '@/server/draft/readModels/memberLeagueDraftsReadModel';

export const dynamic = 'force-dynamic';

const STATUS_LABELS: Record<DraftStatus, string> = {
  SCHEDULED: 'Scheduled',
  LIVE: 'Live',
  PAUSED: 'Paused',
  COMPLETED: 'Completed',
};

function formatStart(draft: MemberLeagueDraft): string {
  if (!draft.startAt) return 'Start time not set';
  try {
    return new Intl.DateTimeFormat('en-AU', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: draft.timeZone,
    }).format(draft.startAt);
  } catch {
    return draft.startAt.toISOString();
  }
}

/**
 * The viewer's league drafts. Drafts are created and run from a league's Draft tab, so every row
 * links there; there is no standalone draft outside a league.
 */
export default async function DraftsPage() {
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(`/login?next=${encodeURIComponent('/drafts')}`);

  const drafts = await listMemberLeagueDrafts(userId);

  return (
    <div className="min-h-screen bg-muted text-foreground">
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="heading-page">Your drafts</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Drafts in the leagues you play in. Open one to go to that league&apos;s Draft tab.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 self-start">
            <Link href="/drafts/practice" className={buttonStyles({ variant: 'primary' })}>
              <Bot className="size-5" aria-hidden="true" />
              Practice vs bots
            </Link>
            <Link href="/drafts/history" className={buttonStyles()}>
              <History className="size-5" aria-hidden="true" />
              Draft history
            </Link>
          </div>
        </header>

        {drafts.length === 0 ? (
          <EmptyState
            title="You're not in any league drafts yet"
            headingLevel={2}
            message="Join or create a league; its commissioner schedules the draft from the league's Draft tab."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/drafts/practice" className={buttonStyles({ variant: 'primary' })}>
                  <Bot className="size-4" aria-hidden="true" />
                  Practice draft vs bots
                </Link>
                <Link href="/leagues/join" className={buttonStyles()}>
                  Join a league
                </Link>
                <Link href="/leagues/new" className={buttonStyles()}>
                  Create a league
                </Link>
              </div>
            }
            className="border border-border bg-card"
          />
        ) : (
          <ul className="flex flex-col gap-3" aria-label="Your league drafts">
            {drafts.map((draft) => (
              <li key={draft.id}>
                <Link
                  href={`/leagues/${encodeURIComponent(draft.leagueId)}?tab=draft`}
                  className="flex flex-col gap-1 rounded-2xl border border-border bg-card p-4 max-md:rounded-none transition hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-product-ring sm:flex-row sm:items-center sm:justify-between"
                >
                  <span className="font-semibold max-md:break-words">{draft.leagueName}</span>
                  <span className="flex items-center gap-3 text-sm text-muted-foreground">
                    <span>{formatStart(draft)}</span>
                    <span className="rounded-sm border border-border bg-muted px-2.5 py-0.5 text-xs font-semibold text-foreground max-md:ml-auto">
                      {STATUS_LABELS[draft.status]}
                    </span>
                    <RowChevron />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
