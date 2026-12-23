import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';

import SocialReportsPanel from '@/components/league/social/SocialReportsPanel';
import { textLinkStyles } from '@/components/ui/controlStyles';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { canManageLeague } from '@/server/leagues/membership';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Reports' };

/**
 * Reported chat and board content, for the owner and co-commissioners. Anyone else gets a 404, a
 * member included: the page's existence says nothing about whether something was reported.
 */
export default async function LeagueSocialReportsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<React.JSX.Element> {
  const [{ id }, userId] = await Promise.all([params, getAuthenticatedUserIdFromServerContext()]);
  const encodedId = encodeURIComponent(id);
  if (!userId)
    redirect(`/login?next=${encodeURIComponent(`/leagues/${encodedId}/social/reports`)}`);
  if (!(await canManageLeague(id, userId))) notFound();

  return (
    <div className="min-h-screen bg-background px-4 py-6 text-foreground sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href={`/leagues/${encodedId}/social`}
          className={`${textLinkStyles} inline-flex min-h-11 items-center gap-2 text-sm`}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to chat
        </Link>
        <SocialReportsPanel leagueId={id} currentUserId={userId} />
      </div>
    </div>
  );
}
