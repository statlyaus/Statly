'use client';

import React, { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Socket } from 'socket.io-client';

import { isDevelopmentAuthEnabled } from '@/lib/devAuth';
import { loadClientAuth } from '@/lib/firebase/loadClientAuth';
import { captureException } from '@/lib/sentry-utils';

interface Props {
  /** Null until sign-in has loaded: no connection is opened. */
  uid: string | null;
  children: ReactNode;
}

const SocketContext = createContext<Socket | null>(null);
// True while live updates keep failing: realtime is switched off, the connection failed five
// times in a row, or the server refused the handshake after a token refresh. Cleared on connect.
const SocketReconnectExhaustedContext = createContext(false);
const SOCKET_AUTH_RETRY_DELAY_MS = 250;
const SOCKET_AUTH_RETRY_ATTEMPTS = 16;
// Socket.IO retries transport failures itself; report only a connection that keeps failing.
const SOCKET_FAILURES_BEFORE_REPORT = 5;

function isSocketDisabled(): boolean {
  return process.env.NEXT_PUBLIC_SOCKET_DISABLED === 'true';
}

export async function resolveSocketAuthToken(
  uid: string,
  forceRefresh = false
): Promise<string | null> {
  if (isDevelopmentAuthEnabled()) {
    return `dev:${uid}`;
  }

  const { auth } = await loadClientAuth();
  const currentUser = auth?.currentUser;
  if (currentUser) {
    return forceRefresh ? currentUser.getIdToken(true) : currentUser.getIdToken();
  }

  return null;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function resolveSocketAuthTokenWithRetry(
  uid: string,
  isCancelled: () => boolean
): Promise<string | null> {
  for (let attempt = 0; attempt < SOCKET_AUTH_RETRY_ATTEMPTS; attempt += 1) {
    if (isCancelled()) return null;

    const token = await resolveSocketAuthToken(uid);
    if (token || isCancelled()) return token;

    await wait(SOCKET_AUTH_RETRY_DELAY_MS);
  }

  return resolveSocketAuthToken(uid);
}

export function SocketProvider({ uid, children }: Props): React.JSX.Element {
  const [socket, setSocket] = useState<Socket | null>(null);
  // Set from the start, not in the effect: changing it after mount makes React throw away and rebuild
  // a page that is still hydrating, which loses keyboard focus.
  const [reconnectExhausted, setReconnectExhausted] = useState(isSocketDisabled);

  useEffect(() => {
    if (isSocketDisabled()) return;
    setReconnectExhausted(false);
    if (!uid) return;

    const socketUrl = process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:3002';
    let cancelled = false;
    let activeSocket: Socket | null = null;
    let removeVisibilityListener: (() => void) | null = null;

    const connectSocket = async () => {
      try {
        // The client library loads here, so a page paints and answers taps without waiting for it.
        const [token, { io }] = await Promise.all([
          resolveSocketAuthTokenWithRetry(uid, () => cancelled),
          import('socket.io-client'),
        ]);
        if (cancelled) {
          return;
        }

        if (!token) {
          captureException(new Error('Socket auth token unavailable'));
          setReconnectExhausted(true);
          return;
        }

        let forceTokenRefresh = false;
        let refreshedAfterRejection = false;
        let consecutiveFailures = 0;
        let failureReported = false;
        const reportPersistentFailure = (err: unknown) => {
          if (failureReported) return;
          failureReported = true;
          captureException(err);
        };

        // A callback, not a fixed value: Socket.IO calls it on every (re)connect, so a reconnect
        // after the first ID token expired (one hour) sends a current token.
        const s = io(socketUrl, {
          auth: (cb) => {
            const forceRefresh = forceTokenRefresh;
            forceTokenRefresh = false;
            resolveSocketAuthToken(uid, forceRefresh)
              .then((freshToken) => cb({ token: freshToken }))
              .catch(() => cb({ token: null }));
          },
          transports: ['websocket', 'polling'],
          reconnection: true,
        });
        activeSocket = s;
        setSocket(s);

        s.on('connect', () => {
          consecutiveFailures = 0;
          refreshedAfterRejection = false;
          failureReported = false;
          setReconnectExhausted(false);
        });

        s.on('connect_error', (err) => {
          if (!s.active) {
            // The server refused the handshake (authentication). Socket.IO does not retry that,
            // so refresh the token and try once more before reporting it.
            if (!refreshedAfterRejection) {
              refreshedAfterRejection = true;
              forceTokenRefresh = true;
              s.connect();
              return;
            }
            reportPersistentFailure(err);
            setReconnectExhausted(true);
            return;
          }

          consecutiveFailures += 1;
          if (consecutiveFailures >= SOCKET_FAILURES_BEFORE_REPORT) {
            reportPersistentFailure(err);
            setReconnectExhausted(true);
          }
        });

        // Keep the socket open across quick tab switches (so background turn alerts and live state
        // stay intact), closing only after the tab stays hidden for 5 minutes.
        const HIDDEN_DISCONNECT_GRACE_MS = 5 * 60 * 1000;
        let hiddenCloseTimer: ReturnType<typeof setTimeout> | null = null;
        const clearHiddenCloseTimer = () => {
          if (hiddenCloseTimer !== null) {
            clearTimeout(hiddenCloseTimer);
            hiddenCloseTimer = null;
          }
        };

        const handleVisibility = () => {
          if (document.visibilityState === 'hidden') {
            clearHiddenCloseTimer();
            hiddenCloseTimer = setTimeout(() => {
              hiddenCloseTimer = null;
              if (document.visibilityState === 'hidden') {
                s.close();
              }
            }, HIDDEN_DISCONNECT_GRACE_MS);
          } else {
            clearHiddenCloseTimer();
            if (!s.connected) {
              s.connect();
            }
          }
        };
        document.addEventListener('visibilitychange', handleVisibility);
        removeVisibilityListener = () => {
          clearHiddenCloseTimer();
          document.removeEventListener('visibilitychange', handleVisibility);
        };
      } catch (err) {
        captureException(err);
        setReconnectExhausted(true);
      }
    };

    void connectSocket();

    return () => {
      cancelled = true;
      removeVisibilityListener?.();
      activeSocket?.disconnect();
      setSocket(null);
    };
  }, [uid]);

  return (
    <SocketContext.Provider value={socket}>
      <SocketReconnectExhaustedContext.Provider value={reconnectExhausted}>
        {children}
      </SocketReconnectExhaustedContext.Provider>
    </SocketContext.Provider>
  );
}

export function useSocket(): Socket | null {
  return useContext(SocketContext);
}

export function useSocketReconnectExhausted(): boolean {
  return useContext(SocketReconnectExhaustedContext);
}
