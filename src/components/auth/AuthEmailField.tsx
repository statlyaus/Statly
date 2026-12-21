'use client';

import { Mail, AlertTriangle } from 'lucide-react';
import { fieldStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { AuthFormState } from './useAuthForm';

/** Email field with inline validation. */
export function AuthEmailField({ form }: { form: AuthFormState }): React.JSX.Element {
  const { showEmailError, email, setEmail, setTouched, validation } = form;

  return (
    <div className="space-y-2">
      <label htmlFor="email" className="block text-sm font-semibold text-foreground">
        Email address
      </label>
      <div className="relative group">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
          <Mail
            aria-hidden="true"
            className={`w-5 h-5 transition-colors ${
              showEmailError
                ? 'text-destructive-text'
                : 'text-muted-foreground group-focus-within:text-foreground'
            }`}
          />
        </div>
        <input
          id="email"
          type="email"
          autoComplete="email"
          placeholder="Enter your email address"
          className={cn(
            fieldStyles(),
            'block h-12 pl-10 pr-10 text-base',
            showEmailError && 'border-destructive'
          )}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onBlur={() => setTouched((current) => ({ ...current, email: true }))}
          required
          aria-invalid={showEmailError || undefined}
          aria-describedby={showEmailError ? 'email-error' : undefined}
        />
      </div>
      {showEmailError && (
        <p id="email-error" className="text-sm text-destructive-text flex items-center gap-1">
          <AlertTriangle aria-hidden="true" className="w-4 h-4" />
          {validation.email.message}
        </p>
      )}
    </div>
  );
}
