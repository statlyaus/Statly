'use client';

import { buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { Spinner } from '@/components/ui/Spinner';
import type { AuthFormState } from './useAuthForm';

/** Google, Facebook and Apple sign-in buttons. */
export function AuthSocialButtons({ form }: { form: AuthFormState }) {
  const {
    isGoogleLoading,
    isAppleLoading,
    isGithubLoading,
    handleGoogleSignIn,
    handleFacebookSignIn,
    handleAppleSignIn,
  } = form;

  return (
    <>
      {/* Social Sign In Buttons */}
      <div className="grid grid-cols-1 gap-3">
        {/* Google Sign In */}
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={isGoogleLoading}
          className={cn(buttonStyles({ variant: 'outline', size: 'lg' }), 'w-full font-medium')}
        >
          {isGoogleLoading ? (
            <>
              <Spinner size="sm" inherit />
              <span>Signing in with Google...</span>
            </>
          ) : (
            <>
              <svg
                aria-hidden="true"
                focusable="false"
                className="w-5 h-5"
                viewBox="0 0 24 24"
                data-provider-logo
              >
                <path
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  fill="#4285F4"
                />
                <path
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  fill="#34A853"
                />
                <path
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  fill="#FBBC05"
                />
                <path
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  fill="#EA4335"
                />
              </svg>
              <span>Continue with Google</span>
            </>
          )}
        </button>

        {/* Facebook Sign In */}
        <button
          type="button"
          onClick={handleFacebookSignIn}
          disabled={isGithubLoading}
          className={cn(buttonStyles({ variant: 'outline', size: 'lg' }), 'w-full font-medium')}
        >
          {isGithubLoading ? (
            <>
              <Spinner size="sm" inherit />
              <span>Signing in with Facebook...</span>
            </>
          ) : (
            <>
              <svg
                aria-hidden="true"
                focusable="false"
                className="w-5 h-5"
                viewBox="0 0 24 24"
                fill="#1877F2"
                data-provider-logo
              >
                <path d="M22.675 0h-21.35C.596 0 0 .593 0 1.326v21.348C0 23.406.596 24 1.325 24h11.495v-9.294H9.69V11.01h3.13V8.414c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.098 2.795.142v3.24l-1.918.001c-1.504 0-1.796.715-1.796 1.764v2.314h3.588l-.467 3.696h-3.12V24h6.116C23.404 24 24 23.406 24 22.674V1.326C24 .593 23.404 0 22.675 0z" />
              </svg>
              <span>Continue with Facebook</span>
            </>
          )}
        </button>

        {/* Apple Sign In */}
        <button
          type="button"
          onClick={handleAppleSignIn}
          disabled={isAppleLoading}
          className={cn(buttonStyles({ variant: 'outline', size: 'lg' }), 'w-full font-medium')}
        >
          {isAppleLoading ? (
            <>
              <Spinner size="sm" inherit />
              <span>Signing in with Apple...</span>
            </>
          ) : (
            <>
              <svg
                aria-hidden="true"
                focusable="false"
                className="w-5 h-5"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M16.365 1.43c0 1.14-.42 2.09-1.25 2.88-.9.87-1.9 1.38-3 1.3-.1-1.05.43-2.06 1.25-2.86.88-.86 2.2-1.49 3-1.32zM20.7 17.4c-.56 1.29-.85 1.86-1.6 3-.95 1.46-2.29 3.28-3.94 3.3-1.47.02-1.85-.95-3.84-.95-1.99 0-2.41.92-3.88.97-1.65.06-2.91-1.58-3.86-3.03C2.03 19.2.6 15.17 2.4 12.09c1.06-1.84 2.95-3 5-3.03 1.57-.03 3.06 1.06 3.84 1.06.78 0 2.66-1.31 4.5-1.12.77.03 2.95.31 4.35 2.34-3.84 2.1-3.22 7.62.6 6.06z" />
              </svg>
              <span>Continue with Apple</span>
            </>
          )}
        </button>
      </div>
    </>
  );
}
