import type { Metadata } from 'next';
import ForgotPasswordForm from './ForgotPasswordForm';
import Button from '@/components/ui/Button';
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
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <h1 className="text-2xl font-semibold text-center">Reset password</h1>
        <ForgotPasswordForm />
        <div className="text-center">
          <Button href={withSafeNext('/login', nextUrl)} variant="secondary">
            Back to sign in
          </Button>
        </div>
      </div>
    </main>
  );
}
