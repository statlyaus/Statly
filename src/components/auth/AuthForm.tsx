'use client';

import { useId } from 'react';
import { motion } from 'framer-motion';
import { NotificationToast } from '@/hooks/useNotification';
import {
  alertStyles,
  buttonStyles,
  fieldLabelStyles,
  fieldStyles,
  noTilt,
} from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { LogIn, AlertTriangle, ShieldCheck, UserPlus } from 'lucide-react';
import { Spinner } from '@/components/ui/Spinner';
import type { AuthFormProps } from '@/components/auth/authFormHelpers';
import { AuthEmailField } from './AuthEmailField';
import { AuthPasswordFields } from './AuthPasswordFields';
import { AuthSocialButtons } from './AuthSocialButtons';
import { SignedInCard } from './SignedInCard';
import { useAuthForm } from './useAuthForm';

const AuthForm = (props: AuthFormProps) => {
  const mfaInputId = useId();
  const form = useAuthForm(props);
  const {
    className,
    autoRedirectIfAuthenticated,
    showModeSwitch,
    isSignup,
    isSubmitting,
    error,
    sessionCheck,
    user,
    notification,
    hideNotification,
    errorRef,
    handleSubmit,
    checkSessionAndRedirect,
    handleModeSwitch,
    mfaChallenge,
    mfaCode,
    setMfaCode,
    isVerifyingMfa,
    handleMfaSubmit,
    handleCancelMfa,
  } = form;

  if (user && autoRedirectIfAuthenticated && sessionCheck === 'checking') {
    return (
      <div className={`flex items-center justify-center p-8 ${className}`}>
        <Spinner label="Checking your session" />
      </div>
    );
  }

  if (user && autoRedirectIfAuthenticated && sessionCheck === 'failed') {
    return (
      <div className={`space-y-4 p-8 text-center ${className}`}>
        <p role="alert" className="text-sm font-medium text-destructive-text">
          {error}
        </p>
        <button
          type="button"
          onClick={() => void checkSessionAndRedirect()}
          className={buttonStyles({ variant: 'outline' })}
        >
          Try again
        </button>
      </div>
    );
  }

  if (user && sessionCheck !== 'ended') {
    return <SignedInCard form={form} user={user} />;
  }

  if (mfaChallenge) {
    const cleanDigits = mfaCode.replace(/\D/g, '');
    return (
      <>
        <NotificationToast notification={notification} onDismiss={hideNotification} />

        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className={className}
        >
          <form onSubmit={handleMfaSubmit} className="space-y-6" noValidate>
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-foreground">
                <ShieldCheck aria-hidden="true" className="h-5 w-5" />
                <h2 className="heading-card">Two-factor verification</h2>
              </div>
              <p className="text-sm text-muted-foreground">
                Enter the 6-digit code from your authenticator app
                {mfaChallenge.displayName ? ` (${mfaChallenge.displayName})` : ''} to finish signing
                in.
              </p>
            </div>

            <label htmlFor={mfaInputId} className={fieldLabelStyles}>
              <span>Authenticator code</span>
              <input
                id={mfaInputId}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoCorrect="off"
                spellCheck={false}
                maxLength={6}
                placeholder="000000"
                value={mfaCode}
                onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                className={cn(fieldStyles(), 'tracking-[0.2em] tabular-nums')}
                required
              />
            </label>

            {error && (
              <motion.div
                ref={errorRef}
                tabIndex={-1}
                role="alert"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className={`flex items-center gap-3 p-4 ${alertStyles({ tone: 'error' })}`}
              >
                <AlertTriangle
                  aria-hidden="true"
                  className="h-5 w-5 flex-shrink-0 text-destructive-text"
                />
                <span className="text-sm font-medium">{error}</span>
              </motion.div>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={isVerifyingMfa || cleanDigits.length !== 6}
                className={cn(buttonStyles({ variant: 'primary', size: 'lg' }), 'flex-1')}
              >
                {isVerifyingMfa ? (
                  <>
                    <Spinner size="sm" inherit />
                    <span>Verifying code...</span>
                  </>
                ) : (
                  <span>Verify code</span>
                )}
              </button>
              <button
                type="button"
                onClick={handleCancelMfa}
                disabled={isVerifyingMfa}
                className={buttonStyles({ variant: 'outline', size: 'lg' })}
              >
                Back to sign in
              </button>
            </div>
          </form>
        </motion.div>
      </>
    );
  }

  return (
    <>
      <NotificationToast notification={notification} onDismiss={hideNotification} />

      <motion.div
        // No fade on the first view: the form would stay invisible until the code loads.
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        className={className}
      >
        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
          <AuthSocialButtons form={form} />

          {/* Divider */}
          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="bg-background px-4 font-medium text-muted-foreground">
                Or continue with email
              </span>
            </div>
          </div>

          {/* Email Field */}
          <AuthEmailField form={form} />

          <AuthPasswordFields form={form} />
          {/* Error Message */}
          {error && (
            <motion.div
              ref={errorRef}
              tabIndex={-1}
              role="alert"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              className={`flex items-center gap-3 p-4 ${alertStyles({ tone: 'error' })}`}
            >
              <AlertTriangle
                aria-hidden="true"
                className="w-5 h-5 text-destructive-text flex-shrink-0"
              />
              <span className="text-sm font-medium">{error}</span>
            </motion.div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isSubmitting}
            className={cn(buttonStyles({ variant: 'primary', size: 'lg' }), noTilt, 'w-full')}
          >
            {isSubmitting ? (
              <>
                <Spinner size="sm" inherit />
                <span>{isSignup ? 'Creating Account...' : 'Signing In...'}</span>
              </>
            ) : (
              <>
                {isSignup ? (
                  <UserPlus aria-hidden="true" className="w-5 h-5" />
                ) : (
                  <LogIn aria-hidden="true" className="w-5 h-5" />
                )}
                <span>{isSignup ? 'Create Account' : 'Sign In'}</span>
              </>
            )}
          </button>

          {/* Mode Switch */}
          {showModeSwitch && (
            <div className="text-center pt-4">
              <p className="text-sm text-muted-foreground">
                {isSignup ? 'Already have an account?' : "Don't have an account?"}{' '}
                <button
                  type="button"
                  onClick={handleModeSwitch}
                  className="font-semibold text-brand-bar hover:text-brand-bar transition-colors underline-offset-4 hover:underline"
                >
                  {isSignup ? 'Sign in' : 'Sign up'}
                </button>
              </p>
            </div>
          )}
        </form>
      </motion.div>
    </>
  );
};

export default AuthForm;
