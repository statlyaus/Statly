import Link from 'next/link';
import type { Metadata } from 'next';

import { AuthEntryShell } from '@/components/auth/AuthEntryShell';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { buttonStyles, focusOutline, noTilt } from '@/components/ui/controlStyles';
import { toSafeRedirect, withSafeNext } from '@/lib/safeRedirect';
import { cn } from '@/lib/utils';

import ForgotPasswordForm from './ForgotPasswordForm';

export const revalidate = 0;
export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Forgot password | Statly',
  description: 'Reset your Statly account password',
};

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = (await searchParams) ?? {};
  const pickFirst = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);
  const nextUrl =
    toSafeRedirect(pickFirst(params.callbackUrl)) ?? toSafeRedirect(pickFirst(params.next));

  return (
    <AuthEntryShell
      badgeLabel="Password reset"
      heading="Reset password"
      description="Enter your email address and we will send you a password reset link."
      legalPrefix="By using Statly, you agree to our"
      mobileMark={
        <p className="pr-[0.9em] text-[clamp(3.2rem,9vw,4.5rem)] leading-none">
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
          Back to sign in
        </Link>
      }
    >
      <ForgotPasswordForm />
    </AuthEntryShell>
  );
}
