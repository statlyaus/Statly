'use client';

import { EnvelopeIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import type { AuthFormState } from './useAuthForm';

/** Email field with inline validation. */
export function AuthEmailField({ form }: { form: AuthFormState }) {
  const { showEmailError, email, setEmail, setTouched, validation } = form;

  return (
    <div className="space-y-2">
      <label htmlFor="email" className="block text-sm font-semibold text-foreground">
        Email Address
      </label>
      <div className="relative group">
        <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
          <EnvelopeIcon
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
          className={`block w-full pl-10 pr-10 py-3 border rounded-md placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent transition-all duration-200 ${
            showEmailError
              ? 'border-destructive bg-field text-field-foreground'
              : 'border-input bg-background text-foreground'
          }`}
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
          <ExclamationTriangleIcon className="w-4 h-4" />
          {validation.email.message}
        </p>
      )}
    </div>
  );
}
