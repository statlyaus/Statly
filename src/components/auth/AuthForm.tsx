'use client';

import { motion } from 'framer-motion';
import { NotificationToast } from '@/hooks/useNotification';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { LogIn, AlertTriangle, UserPlus } from 'lucide-react';
import { Spinner } from '@/components/ui/Spinner';
import type { AuthFormProps } from '@/components/auth/authFormHelpers';
import { AuthEmailField } from './AuthEmailField';
import { AuthPasswordFields } from './AuthPasswordFields';
import { AuthSocialButtons } from './AuthSocialButtons';
import { SignedInCard } from './SignedInCard';
import { useAuthForm } from './useAuthForm';

const AuthForm = (props: AuthFormProps) => {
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
    loading,
    notification,
    hideNotification,
    errorRef,
    handleSubmit,
    checkSessionAndRedirect,
    handleModeSwitch,
  } = form;

  if (loading) {
    return (
      <div className={`flex items-center justify-center p-8 ${className}`}>
        <div className="text-center">
          <div className="loading loading-spinner loading-lg text-primary mb-4"></div>
          <p className="text-base-content/70">Loading authentication...</p>
        </div>
      </div>
    );
  }

  if (user && autoRedirectIfAuthenticated && sessionCheck === 'checking') {
    return (
      <div className={`flex items-center justify-center p-8 ${className}`}>
        <p className="text-muted-foreground">Checking your session...</p>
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
    // The toast renders here too: a failed sign-out leaves the user signed in, on this card.
    return (
      <>
        <NotificationToast notification={notification} onDismiss={hideNotification} />
        <SignedInCard form={form} user={user} />
      </>
    );
  }

  return (
    <>
      <NotificationToast notification={notification} onDismiss={hideNotification} />

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className={className}
      >
        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-6" noValidate>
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
              <AlertTriangle className="w-5 h-5 text-destructive-text flex-shrink-0" />
              <span className="text-sm font-medium">{error}</span>
            </motion.div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isSubmitting}
            className={cn(buttonStyles({ variant: 'primary', size: 'lg' }), 'w-full')}
          >
            {isSubmitting ? (
              <>
                <Spinner size="sm" inherit />
                <span>{isSignup ? 'Creating Account...' : 'Signing In...'}</span>
              </>
            ) : (
              <>
                {isSignup ? <UserPlus className="w-5 h-5" /> : <LogIn className="w-5 h-5" />}
                <span>{isSignup ? 'Create Account' : 'Sign In'}</span>
              </>
            )}
          </button>

          {/* Divider */}
          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-4 bg-background text-muted-foreground font-medium">
                Or continue with
              </span>
            </div>
          </div>

          <AuthSocialButtons form={form} />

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
