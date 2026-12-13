import Link from 'next/link';
import type { Metadata } from 'next';
import ForgotPasswordForm from './ForgotPasswordForm';
import Button from '@/components/ui/Button';
import LegalLinks from '@/components/LegalLinks';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { focusOutline } from '@/components/ui/controlStyles';
import { toSafeRedirect, withSafeNext } from '@/lib/safeRedirect';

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
    <main className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <p className="mb-6 pr-[0.9em] text-[clamp(3.2rem,9vw,5rem)] leading-none">
            <Link href="/" aria-label="Statly home" className={`inline-block ${focusOutline}`}>
              <StatlyWordmark size="lockup" className="text-foreground" />
            </Link>
          </p>
          <h1 className="text-2xl font-semibold text-foreground">Reset password</h1>
        </div>
        <ForgotPasswordForm />
        <div className="text-center">
          <Button href={withSafeNext('/login', nextUrl)} variant="secondary">
            Back to sign in
          </Button>
        </div>
        <LegalLinks prefix="By using Statly, you agree to our" className="pt-2" />
      </div>
    </main>
  );
}
