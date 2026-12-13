'use client';

import { useState } from 'react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { LogOut, CheckCircle2, Mail, ShieldCheck, User } from 'lucide-react';
import type { AuthUser } from '@/contexts/AuthContext';
import { formatSignInMethod } from '@/lib/authSignInMethod';
import type { AuthFormState } from './useAuthForm';

/** Shown to a signed-in user: who they are, their status and a sign-out button. */
export function SignedInCard({ form, user }: { form: AuthFormState; user: AuthUser }) {
  const { className, handleLogout, signOutFailed } = form;
  const signInMethod = formatSignInMethod(user.providerIds);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);
  const showAvatar = Boolean(user.photoURL) && failedPhotoUrl !== user.photoURL;

  return (
    <section
      aria-labelledby="auth-signed-in-heading"
      className={`border border-border bg-background p-5 ${className}`}
    >
      <div className="flex items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-bar text-brand-bar-foreground">
          {showAvatar && user.photoURL ? (
            // eslint-disable-next-line @next/next/no-img-element -- external OAuth avatar URL with fallback
            <img
              src={user.photoURL}
              alt=""
              width={56}
              height={56}
              referrerPolicy="no-referrer"
              onError={() => setFailedPhotoUrl(user.photoURL ?? null)}
              className="h-full w-full object-cover"
            />
          ) : (
            <User aria-hidden="true" className="h-7 w-7" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h3 id="auth-signed-in-heading" className="text-xl font-semibold text-foreground">
            Welcome back
          </h3>
          <p className="truncate text-muted-foreground">{user.displayName || user.email}</p>
          <p className="mt-1 flex items-center gap-2 text-sm text-success">
            <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
            Authenticated
          </p>
        </div>
      </div>

      <dl className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-3">
          <ShieldCheck aria-hidden="true" className="h-6 w-6 text-muted-foreground" />
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Status</dt>
            <dd className="font-semibold text-foreground">
              {signInMethod ? `Active · ${signInMethod}` : 'Active'}
            </dd>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Mail aria-hidden="true" className="h-6 w-6 text-muted-foreground" />
          <div className="min-w-0">
            <dt className="text-xs font-medium text-muted-foreground">Email</dt>
            {user.email ? (
              <dd className="truncate font-semibold text-foreground">{user.email}</dd>
            ) : null}
            <dd
              className={
                user.email ? 'text-xs text-muted-foreground' : 'font-semibold text-foreground'
              }
            >
              {user.emailVerified ? 'Email verified' : 'Verification needed'}
            </dd>
          </div>
        </div>
      </dl>

      <div className="mt-5 flex flex-col items-start gap-2">
        <button
          type="button"
          onClick={handleLogout}
          className={cn(buttonStyles({ variant: 'outline' }), 'text-destructive-text')}
        >
          <LogOut aria-hidden="true" className="h-5 w-5" />
          Sign out
        </button>
        {signOutFailed && (
          <p role="alert" className="text-sm text-destructive-text">
            You&apos;re still signed in. Check your connection and try again.
          </p>
        )}
      </div>
    </section>
  );
}
