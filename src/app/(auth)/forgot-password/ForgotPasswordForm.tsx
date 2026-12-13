'use client';

import { useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { auth } from '@/lib/firebase/clientAuth';
import { cn } from '@/lib/utils';
import { Mail, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Spinner } from '@/components/ui/Spinner';

function toResetErrorMessage(err: unknown): string {
  const code = typeof err === 'object' && err && 'code' in err ? String(err.code) : '';
  if (code === 'auth/invalid-email') return 'Enter a valid email address.';
  return "We couldn't send the reset link. Check your connection and try again.";
}

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!email) {
      setError('Email is required');
      return;
    }
    if (!auth) {
      setError('Password reset is unavailable right now. Try again in a moment.');
      return;
    }

    setSubmitting(true);
    try {
      await sendPasswordResetEmail(auth, email);
      setSuccess('If an account exists for this email, a password reset link has been sent.');
    } catch (err: unknown) {
      setError(toResetErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="border border-border bg-background p-5 sm:p-6">
      <form onSubmit={onSubmit} className="space-y-6">
        <div className="space-y-2">
          <label htmlFor="email" className="block text-sm font-semibold text-foreground">
            Email Address
          </label>
          <div className="relative">
            <input
              id="email"
              type="email"
              autoComplete="email"
              className={cn(
                'block h-11 w-full rounded-md border bg-background pl-10 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                error ? 'border-destructive' : 'border-input'
              )}
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'forgot-password-error' : undefined}
              required
            />
            <Mail
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground"
            />
          </div>
        </div>

        {error && (
          <div
            id="forgot-password-error"
            role="alert"
            className={`flex items-start gap-3 p-3 text-sm font-medium ${alertStyles({ tone: 'error' })}`}
          >
            <AlertTriangle aria-hidden="true" className="h-5 w-5 shrink-0 text-destructive-text" />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div
            role="status"
            className={`flex items-start gap-3 p-3 text-sm font-medium ${alertStyles({ tone: 'success' })}`}
          >
            <CheckCircle2 aria-hidden="true" className="h-5 w-5 shrink-0 text-success" />
            <span>{success}</span>
          </div>
        )}

        <button
          type="submit"
          className={cn(buttonStyles({ variant: 'primary' }), 'w-full')}
          disabled={submitting}
        >
          {submitting ? (
            <>
              <Spinner size="sm" inherit />
              Sending reset link...
            </>
          ) : (
            'Send reset link'
          )}
        </button>
      </form>
    </div>
  );
}
