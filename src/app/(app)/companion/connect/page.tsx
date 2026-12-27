'use client';

import { useEffect, useId, useRef, useState, type ReactElement } from 'react';
import { useRouter } from 'next/navigation';

import { alertStyles, badgeStyles, buttonStyles } from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import { useAuth } from '@/contexts/AuthContext';
import { getFreshAuthHeader } from '@/lib/authenticatedFetch';
import { cn } from '@/lib/utils';

export default function CompanionConnectPage(): ReactElement {
  const cardTitleId = useId();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const timeoutRef = useRef<number | null>(null);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected' | 'missing-extension'>(
    'idle'
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const clearPairTimeout = () => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      const data = event.data as { type?: unknown; error?: unknown } | null;
      if (data?.type === 'STATLY_COMPANION_CONNECTED') {
        clearPairTimeout();
        setStatus('connected');
        setErrorMessage(null);
      } else if (data?.type === 'STATLY_COMPANION_ERROR') {
        clearPairTimeout();
        setStatus('idle');
        setErrorMessage(
          typeof data.error === 'string' && data.error
            ? data.error
            : 'Could not pair with the Companion extension.'
        );
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      clearPairTimeout();
      window.removeEventListener('message', onMessage);
    };
  }, []);

  const handleConnect = async () => {
    if (authLoading) return;
    clearPairTimeout();
    setErrorMessage(null);
    setStatus('connecting');
    try {
      const authHeader = await getFreshAuthHeader(user?.uid);
      if (!authHeader) {
        setStatus('idle');
        setErrorMessage('Sign in to Statly first, then connect the Companion extension.');
        return;
      }

      window.postMessage(
        {
          type: 'STATLY_COMPANION_PAIR',
          authHeader,
        },
        window.location.origin
      );

      timeoutRef.current = window.setTimeout(() => {
        timeoutRef.current = null;
        setStatus((current) => (current === 'connecting' ? 'missing-extension' : current));
      }, 3000);
    } catch (error) {
      clearPairTimeout();
      setStatus('idle');
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not pair with the Companion extension.'
      );
    }
  };

  const isBusy = authLoading || status === 'connecting';

  return (
    <div className="min-h-screen bg-muted px-4 py-8 text-foreground sm:px-6">
      <div className="mx-auto max-w-lg space-y-6">
        <header className="space-y-2">
          <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
            Chrome extension
          </span>
          <h1 className="heading-page text-foreground">Connect Statly Companion</h1>
          <p className="text-sm leading-6 text-muted-foreground">
            Link this browser session to the Statly Companion extension to check live H2H category
            scores in your toolbar and tailor FootyWire and AFL.com.au player badges to your active
            league.
          </p>
        </header>

        <section
          aria-labelledby={cardTitleId}
          className="space-y-4 border border-border bg-card p-4 sm:p-6"
        >
          <h2 id={cardTitleId} className="heading-card text-foreground">
            Browser pairing
          </h2>

          {status === 'connected' && (
            <div role="status" className={cn(alertStyles({ tone: 'success' }), 'p-3 text-sm')}>
              Statly Companion is connected. Open the Statly icon in your Chrome toolbar to see your
              league. The connection lasts about an hour, then you connect again here.
            </div>
          )}

          {status === 'missing-extension' && (
            <div role="alert" className={cn(alertStyles({ tone: 'outage' }), 'p-3 text-sm')}>
              No response from Statly Companion. Check that the extension is installed and enabled
              in Chrome, then try again.
            </div>
          )}

          {errorMessage && (
            <div role="alert" className={cn(alertStyles({ tone: 'error' }), 'p-3 text-sm')}>
              {errorMessage}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleConnect()}
              className={buttonStyles({ variant: 'primary' })}
            >
              {isBusy && <Spinner size="sm" inherit />}
              {authLoading
                ? 'Checking sign-in…'
                : status === 'connecting'
                  ? 'Connecting…'
                  : status === 'connected'
                    ? 'Reconnect extension'
                    : 'Connect extension'}
            </button>
            <button
              type="button"
              onClick={() => router.push('/dashboard')}
              className={buttonStyles({ variant: 'outline' })}
            >
              Back to dashboard
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
