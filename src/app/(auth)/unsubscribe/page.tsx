import type { Metadata } from 'next';
import Link from 'next/link';

import { AuthEntryShell } from '@/components/auth/AuthEntryShell';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { buttonStyles, focusOutline, noTilt } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { readEmailSubscription } from '@/server/notifications/emailUnsubscribe';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'League emails | Statly',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

/**
 * Where the unsubscribe link in a league email lands. It needs no sign-in, and only the button
 * changes anything: mail scanners open every link in an email.
 */
export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const token = typeof params.token === 'string' ? params.token : '';
  const subscription = await readEmailSubscription(token);
  const failed = params.failed === '1' && subscription.state === 'on';
  const league = subscription.state === 'invalid' ? null : subscription.league;
  const from = league ? ` from ${league.name}` : '';

  const words = {
    invalid: {
      heading: 'This link no longer works',
      description:
        'Unsubscribe links last 30 days. You can still turn league emails off in your team settings.',
    },
    on: {
      heading: 'Stop league emails?',
      description: `You’ll stop getting league emails${from}. Alerts inside Statly stay as they are.`,
    },
    off: {
      heading: 'League emails are off',
      description: `You won’t get league emails${from}. You can turn them back on in your team settings.`,
    },
  }[subscription.state];

  const settingsLink = (
    <Link
      href={league ? `/leagues/${encodeURIComponent(league.id)}?tab=team-settings` : '/leagues'}
      className={cn(buttonStyles({ variant: 'outline' }), noTilt, 'w-full')}
    >
      {league ? 'Open team settings' : 'Open my leagues'}
    </Link>
  );

  return (
    <AuthEntryShell
      badgeLabel="League emails"
      heading={words.heading}
      description={words.description}
      legalPrefix="By using Statly, you agree to our"
      mobileMark={
        <p className="pr-[0.9em] text-[clamp(3.2rem,9vw,4.5rem)] leading-none">
          <Link href="/" aria-label="Statly home" className={`inline-block ${focusOutline}`}>
            <StatlyWordmark size="lockup" className="text-foreground" />
          </Link>
        </p>
      }
      footerActions={subscription.state === 'on' ? settingsLink : undefined}
    >
      {subscription.state === 'on' ? (
        <form
          method="post"
          action={`/api/notifications/unsubscribe?token=${encodeURIComponent(token)}`}
        >
          {failed ? (
            <p role="alert" className="mb-4 font-sans text-sm text-destructive">
              That didn’t save. Your league emails are still on. Please try again.
            </p>
          ) : null}
          <input type="hidden" name="from" value="page" />
          <button
            type="submit"
            className={cn(buttonStyles({ variant: 'primary' }), noTilt, 'w-full')}
          >
            Turn off league emails
          </button>
        </form>
      ) : (
        settingsLink
      )}
    </AuthEntryShell>
  );
}
