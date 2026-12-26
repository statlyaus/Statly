import { useEffect, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { io, type Socket } from 'socket.io-client';

import { socketUrl } from '~/config';
import { auth } from '~/lib/firebase';

/**
 * One live connection, open only while a page that needs it is showing. The server keeps the truth:
 * a page loads its state over HTTP, treats an event as news that something changed, and loads again
 * whenever this comes back `connected` (docs/architecture/realtime.md).
 */
export type LiveStatus = 'off' | 'connecting' | 'connected' | 'failed';

const FAILURES_BEFORE_SAYING_SO = 5;
const RETURN_AFTER_MS = 1000;
let socket: Socket | null = null;
let status: LiveStatus = 'off';
let users = 0;
let failures = 0;
const listeners = new Set<() => void>();

function setStatus(next: LiveStatus) {
  if (status === next) return;
  status = next;
  listeners.forEach((listener) => listener());
}

function create(): Socket | null {
  if (!socketUrl) return null;
  let forceRefresh = false;
  let retriedRefusal = false;
  const created = io(socketUrl, {
    autoConnect: false,
    // Session affinity on the server is a cookie, which only a single websocket does without.
    transports: ['websocket'],
    // Asked for on every connect, so a reconnect after an hour sends a current token.
    auth: (send) => {
      const fresh = forceRefresh;
      forceRefresh = false;
      Promise.resolve(auth?.currentUser?.getIdToken(fresh))
        .then((token) => send({ token: token ?? null }))
        .catch(() => send({ token: null }));
    },
  });
  created.on('connect', () => {
    failures = 0;
    retriedRefusal = false;
    setStatus('connected');
  });
  created.on('disconnect', (reason) => {
    setStatus(users > 0 ? 'connecting' : 'off');
    // Socket.IO comes back by itself from every loss but one the server chose.
    if (reason === 'io server disconnect') {
      setTimeout(() => {
        if (users > 0 && socket === created) created.connect();
      }, RETURN_AFTER_MS);
    }
  });
  created.on('connect_error', () => {
    // An inactive socket was refused at the handshake, which Socket.IO does not retry itself.
    if (!created.active && !retriedRefusal) {
      retriedRefusal = true;
      forceRefresh = true;
      created.connect();
      return;
    }
    failures += 1;
    if (!created.active || failures >= FAILURES_BEFORE_SAYING_SO) setStatus('failed');
  });
  return created;
}

function open() {
  socket ??= create();
  if (!socket) return setStatus('failed');
  if (!socket.connected) setStatus('connecting');
  socket.connect();
}

// The system stops a background app's network, so leave cleanly and rejoin on return.
AppState.addEventListener('change', (state) => {
  if (users === 0) return;
  if (state === 'active') open();
  else if (state === 'background') socket?.disconnect();
});

/** Drop the connection with the outgoing coach's credential. */
export function closeSocket(): void {
  socket?.disconnect();
  socket = null;
  setStatus('off');
}

/** Opens the connection while the calling page is mounted and `enabled`. */
export function useLiveSocket(enabled = true): { socket: Socket | null; status: LiveStatus } {
  useEffect(() => {
    if (!enabled) return;
    users += 1;
    if (users === 1) open();
    return () => {
      users -= 1;
      if (users === 0) {
        socket?.disconnect();
        setStatus('off');
      }
    };
  }, [enabled]);
  const current = useSyncExternalStore(subscribe, () => status);
  return { socket, status: current };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
