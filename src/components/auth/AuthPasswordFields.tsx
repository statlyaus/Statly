'use client';

import { AlertTriangle, Eye, EyeOff, Lock } from 'lucide-react';
import { getPasswordStrength, getPasswordStrengthLabel } from './authFormValidation';
import type { AuthFormState } from './useAuthForm';

/** Password field with strength meter, plus the confirm field when signing up. */
export function AuthPasswordFields({ form }: { form: AuthFormState }) {
  const {
    showPasswordError,
    isSignup,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    showPassword,
    setShowPassword,
    showConfirmPassword,
    setShowConfirmPassword,
    setTouched,
    validation,
  } = form;

  return (
    <>
      {/* Password Field */}
      <div className="space-y-2">
        <label htmlFor="password" className="block text-sm font-semibold text-foreground">
          Password
        </label>
        <div className="relative group">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
            <Lock
              aria-hidden="true"
              className={`w-5 h-5 transition-colors ${
                showPasswordError
                  ? 'text-destructive-text'
                  : 'text-muted-foreground group-focus-within:text-foreground'
              }`}
            />
          </div>
          <input
            id="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            placeholder="Enter your password"
            className={`block w-full pl-10 pr-10 py-3 border rounded-md placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent transition-all duration-200 ${
              showPasswordError
                ? 'border-destructive bg-field text-field-foreground'
                : 'border-input bg-background text-foreground'
            }`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onBlur={() => setTouched((current) => ({ ...current, password: true }))}
            required
            aria-invalid={showPasswordError || undefined}
            aria-describedby={showPasswordError ? 'password-error' : undefined}
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted-foreground hover:text-foreground transition-colors"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
          >
            {showPassword ? (
              <EyeOff aria-hidden="true" className="w-5 h-5" />
            ) : (
              <Eye aria-hidden="true" className="w-5 h-5" />
            )}
          </button>
        </div>

        {/* Password Strength Indicator (for signup) */}
        {isSignup && password && (
          <div className="mt-3">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-medium text-muted-foreground">Password strength</span>
              <span
                className={`text-xs font-semibold ${
                  getPasswordStrength(password) < 25
                    ? 'text-destructive-text'
                    : getPasswordStrength(password) < 50
                      ? 'text-foreground'
                      : getPasswordStrength(password) < 75
                        ? 'text-brand-bar'
                        : 'text-success'
                }`}
              >
                {getPasswordStrengthLabel(getPasswordStrength(password)).label}
              </span>
            </div>
            <div className="w-full bg-muted h-2 overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  getPasswordStrength(password) < 25
                    ? 'bg-destructive'
                    : getPasswordStrength(password) < 50
                      ? 'bg-warning-text'
                      : getPasswordStrength(password) < 75
                        ? 'bg-brand-bar'
                        : 'bg-success'
                }`}
                style={{ width: `${getPasswordStrength(password)}%` }}
              />
            </div>
          </div>
        )}

        {showPasswordError && (
          <p
            id="password-error"
            className="text-sm text-destructive-text flex items-center gap-1 mt-2"
          >
            <AlertTriangle aria-hidden="true" className="w-4 h-4" />
            {validation.password.message}
          </p>
        )}
      </div>

      {/* Confirm Password Field (for signup) */}
      {isSignup && (
        <div className="space-y-2">
          <label htmlFor="confirmPassword" className="block text-sm font-semibold text-foreground">
            Confirm Password
          </label>
          <div className="relative group">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Lock
                aria-hidden="true"
                className={`w-5 h-5 transition-colors ${
                  confirmPassword && password !== confirmPassword
                    ? 'text-destructive-text'
                    : 'text-muted-foreground group-focus-within:text-foreground'
                }`}
              />
            </div>
            <input
              id="confirmPassword"
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Confirm your password"
              className={`block w-full pl-10 pr-10 py-3 border rounded-md placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent transition-all duration-200 ${
                confirmPassword && password !== confirmPassword
                  ? 'border-destructive bg-field text-field-foreground'
                  : 'border-input bg-background text-foreground'
              }`}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-muted-foreground hover:text-foreground transition-colors"
              aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
            >
              {showConfirmPassword ? (
                <EyeOff aria-hidden="true" className="w-5 h-5" />
              ) : (
                <Eye aria-hidden="true" className="w-5 h-5" />
              )}
            </button>
          </div>
          {confirmPassword && password !== confirmPassword && (
            <p className="text-sm text-destructive-text flex items-center gap-1">
              <AlertTriangle aria-hidden="true" className="w-4 h-4" />
              Passwords do not match
            </p>
          )}
        </div>
      )}
    </>
  );
}
