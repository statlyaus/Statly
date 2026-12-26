import Link from 'next/link';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { tippingInviteMetadata } from '@/app/inviteMetadata';
import { AuthEntryShell } from '@/components/auth/AuthEntryShell';
import AuthForm from '@/components/auth/AuthForm';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { buttonStyles, focusOutline, noTilt } from '@/components/ui/controlStyles';
import { readAuthEntry } from '@/lib/authEntry';
import { withSafeNext } from '@/lib/safeRedirect';
import { cn } from '@/lib/utils';

export const revalidate = 0;
export const dynamic = 'force-dynamic';

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { nextUrl } = await readAuthEntry(searchParams);
  return {
    title: 'Sign in | Statly',
    description: 'Sign in to your Statly account',
    ...(await tippingInviteMetadata(nextUrl)),
  };
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { nextUrl, isTipping } = await readAuthEntry(searchParams);

  return (
    <AuthEntryShell
      product={isTipping ? 'tipping' : 'fantasy'}
      badgeLabel={isTipping ? 'AFL Tipping' : 'AFL Fantasy'}
      heading="Sign in to Statly"
      description={
        isTipping
          ? 'Enter your tips and check the ladder in your comps.'
          : 'Access your leagues, draft rooms, watchlists, and commissioner tools.'
      }
      legalPrefix="By signing in, you agree to our"
      mobileMark={
        <p className="pr-[0.9em] text-[clamp(3.6rem,11vw,5.5rem)] leading-none">
          <Link href="/" aria-label="Statly home" className={`inline-block ${focusOutline}`}>
            <StatlyWordmark size="lockup" className="text-foreground" />
          </Link>
        </p>
      }
      footerActions={
        <div className="flex flex-col gap-3">
          <Link
            href={withSafeNext('/register', nextUrl)}
            className={cn(buttonStyles({ variant: 'outline' }), noTilt, 'w-full')}
          >
            Don&apos;t have an account? Sign up
          </Link>
          <Link
            href={withSafeNext('/forgot-password', nextUrl)}
            className={cn(buttonStyles({ variant: 'ghost', size: 'sm' }), 'w-full')}
          >
            Forgot password?
          </Link>
        </div>
      }
    >
      <Suspense
        fallback={
          <div
            role="status"
            aria-busy="true"
            className="animate-pulse motion-reduce:animate-none space-y-6"
          >
            <span className="sr-only">Loading sign-in form</span>
            <div className="h-12 bg-muted" />
            <div className="h-12 bg-muted" />
            <div className="h-12 bg-muted" />
          </div>
        }
      >
        <AuthForm
          initialMode="login"
          autoRedirectIfAuthenticated={true}
          nextUrl={nextUrl}
          className="space-y-6"
          showModeSwitch={false}
        />
      </Suspense>
    </AuthEntryShell>
  );
}
