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
                className="h-7 w-auto shrink-0"
                viewBox="0 0 170 170"
                fill="currentColor"
                data-provider-logo
              >
                <path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.35.13-9.13-1.9-14.34-6.08-3.69-3.03-7.61-7.82-11.77-14.37-5.93-9.28-10.72-19.99-14.38-32.15-3.66-12.16-5.49-23.51-5.49-34.04 0-12.69 3.19-23.36 9.56-32.02 6.38-8.66 14.33-13.11 23.86-13.35 4.58 0 10.09 1.4 16.54 4.18 6.44 2.79 10.57 4.21 12.39 4.27 1.34 0 5.93-1.66 13.75-4.97 7.82-3.31 14.42-4.69 19.79-4.15 14.64 1.18 25.66 6.95 33.05 17.32-13.09 7.94-19.52 19.05-19.3 33.33.22 11.12 4.18 20.38 11.88 27.76 5.47 5.21 12.01 8.51 19.62 9.91-1.57 4.71-3.35 9.21-5.34 13.5zM119.22 31.01c0 8.71-3.18 16.84-9.53 24.37-7.66 8.95-16.92 14.12-26.97 13.3-.13-1.05-.21-2.16-.21-3.34 0-8.36 3.63-17.3 10.88-25.3 3.46-3.97 7.87-7.27 13.22-9.9 5.34-2.61 10.4-4.05 15.17-4.31.18 1.75.26 3.49.26 5.18z" />
              </svg>
              <span>Continue with Apple</span>
            </>
          )}
        </button>
      </div>
    </>
  );
}
