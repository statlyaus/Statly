import Link from 'next/link';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { AuthEntryShell } from '@/components/auth/AuthEntryShell';
import AuthForm from '@/components/auth/AuthForm';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { buttonStyles, focusOutline, noTilt } from '@/components/ui/controlStyles';
import { readAuthEntry } from '@/lib/authEntry';
import { withSafeNext } from '@/lib/safeRedirect';
import { cn } from '@/lib/utils';

export const revalidate = 0;
export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Create account | Statly',
  description: 'Create your Statly account',
};

export default async function RegisterPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { nextUrl, isTipping } = await readAuthEntry(searchParams);

  return (
    <AuthEntryShell
      product={isTipping ? 'tipping' : 'fantasy'}
      badgeLabel="New account"
      heading="Create your Statly account"
      description={
        isTipping
          ? 'Tip every AFL match, and start a comp or join one with its code.'
          : 'Start a new category head-to-head AFL fantasy league or join with an invite code.'
      }
      legalPrefix="By creating an account, you agree to our"
      mobileMark={
        <p className="pr-[0.9em] text-[clamp(3.6rem,11vw,5.5rem)] leading-none">
          <Link href="/" aria-label="Statly home" className={`inline-block ${focusOutline}`}>
            <StatlyWordmark size="lockup" className="text-foreground" />
          </Link>
        </p>
      }
      footerActions={
        <Link
          href={withSafeNext('/login', nextUrl)}
          className={cn(buttonStyles({ variant: 'outline' }), noTilt, 'w-full')}
        >
          Already have an account? Sign in
        </Link>
      }
    >
      <Suspense
        fallback={
          <div
            role="status"
            aria-busy="true"
            className="animate-pulse motion-reduce:animate-none space-y-6"
          >
            <span className="sr-only">Loading sign-up form</span>
            <div className="h-12 bg-muted" />
            <div className="h-12 bg-muted" />
            <div className="h-12 bg-muted" />
          </div>
        }
      >
        <AuthForm
          initialMode="signup"
          autoRedirectIfAuthenticated={true}
          nextUrl={nextUrl}
          className="space-y-6"
          showModeSwitch={false}
        />
      </Suspense>
    </AuthEntryShell>
  );
}
