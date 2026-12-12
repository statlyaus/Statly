'use client';

import { buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import {
  ArrowRightOnRectangleIcon,
  CheckCircleIcon,
  EnvelopeIcon,
  ShieldCheckIcon,
  UserIcon,
} from '@heroicons/react/24/outline';
import type { AuthUser } from '@/contexts/AuthContext';
import type { AuthFormState } from './useAuthForm';

/** Shown to a signed-in user: who they are, their status and a sign-out button. */
export function SignedInCard({ form, user }: { form: AuthFormState; user: AuthUser }) {
  const { className, handleLogout } = form;

  return (
    <section
      aria-labelledby="auth-signed-in-heading"
      className={`border border-border bg-background p-5 ${className}`}
    >
      <div className="flex items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-bar text-brand-bar-foreground">
          {user.photoURL ? (
            <img src={user.photoURL} alt="" className="h-full w-full object-cover" />
          ) : (
            <UserIcon aria-hidden="true" className="h-7 w-7" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <h3 id="auth-signed-in-heading" className="text-xl font-semibold text-foreground">
            Welcome back!
          </h3>
          <p className="truncate text-muted-foreground">{user.displayName || user.email}</p>
          <p className="mt-1 flex items-center gap-2 text-sm text-success">
            <CheckCircleIcon aria-hidden="true" className="h-4 w-4" />
            Authenticated
          </p>
        </div>
      </div>

      <dl className="mt-5 grid gap-3 sm:grid-cols-2">
        <div className="flex items-center gap-3 rounded-md bg-muted p-3">
          <ShieldCheckIcon aria-hidden="true" className="h-6 w-6 text-muted-foreground" />
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Status</dt>
            <dd className="font-semibold text-foreground">Active</dd>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-md bg-muted p-3">
          <EnvelopeIcon aria-hidden="true" className="h-6 w-6 text-muted-foreground" />
          <div>
            <dt className="text-xs font-medium text-muted-foreground">Email</dt>
            <dd className="font-semibold text-foreground">
              {user.emailVerified ? 'Email verified' : 'Verification needed'}
            </dd>
          </div>
        </div>
      </dl>

      <button
        type="button"
        onClick={handleLogout}
        className={cn(buttonStyles({ variant: 'outline' }), 'mt-5 text-destructive-text')}
      >
        <ArrowRightOnRectangleIcon aria-hidden="true" className="h-5 w-5" />
        Sign Out
      </button>
    </section>
  );
}
