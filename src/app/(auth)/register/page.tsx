import Link from 'next/link';
import AuthForm from '@/components/auth/AuthForm';
import Button from '@/components/ui/Button';
import LegalLinks from '@/components/LegalLinks';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { focusOutline } from '@/components/ui/controlStyles';
import { toSafeRedirect, withSafeNext } from '@/lib/safeRedirect';
import type { Metadata } from 'next';
import { Suspense } from 'react';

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
  const params = (await searchParams) ?? {};
  const pickFirst = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v);
  const nextUrl =
    toSafeRedirect(pickFirst(params.callbackUrl)) ?? toSafeRedirect(pickFirst(params.next));

  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen w-full max-w-3xl items-center px-4 py-8 sm:px-6 lg:px-8">
        <section className="w-full py-8 sm:py-10">
          <div className="mx-auto w-full max-w-xl">
            <div className="mb-10 text-center">
              <p className="mb-8 pr-[0.9em] text-[clamp(4.2rem,11vw,8.5rem)] leading-none">
                <Link href="/" aria-label="Statly home" className={`inline-block ${focusOutline}`}>
                  <StatlyWordmark size="lockup" className="text-foreground" />
                </Link>
              </p>
              <h1 className="text-3xl font-semibold tracking-normal text-foreground">
                Create your Statly account
              </h1>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                Start or join a category head-to-head AFL fantasy league.
              </p>
            </div>

            <div className="border border-border bg-background p-5 sm:p-6">
              <Suspense
                fallback={
                  <div
                    role="status"
                    aria-busy="true"
                    className="animate-pulse motion-reduce:animate-none space-y-6"
                  >
                    <span className="sr-only">Loading sign-up form</span>
                    <div className="h-12 bg-muted"></div>
                    <div className="h-12 bg-muted"></div>
                    <div className="h-12 bg-muted"></div>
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

              <div className="mt-8 border-t border-border pt-6">
                <Button
                  href={withSafeNext('/login', nextUrl)}
                  variant="secondary"
                  className="w-full justify-center"
                >
                  Already have an account? Sign in
                </Button>
              </div>
            </div>

            <LegalLinks
              prefix="By creating an account, you agree to our"
              className="mt-8 text-center"
            />
          </div>
        </section>
      </div>
    </main>
  );
}
