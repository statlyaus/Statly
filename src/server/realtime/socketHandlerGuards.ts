import { logger } from '@/lib/logger';

// Guards for Socket.IO event handlers. A client controls every argument of an event, including
// whether the payload exists and whether the last argument is an acknowledgement function, so a
// handler must never trust either. Socket.IO ignores a handler's returned promise: a rejection
// would reach the process-level `unhandledRejection` handler instead of the client.

type GuardedSocket = { id: string; data: { userId?: unknown } };

/** Wraps a handler so a throw or rejection is logged (and sent to Sentry), never left unhandled. */
export function safeSocketHandler<Args extends unknown[]>(
  socket: GuardedSocket,
  event: string,
  handler: (...args: Args) => unknown
): (...args: Args) => Promise<void> {
  return async (...args: Args) => {
    try {
      await handler(...args);
    } catch (error) {
      // logger.error forwards to Sentry once initProcessSentry has run.
      logger.error('Socket.IO handler failed', error, {
        socketId: socket.id,
        userId: typeof socket.data.userId === 'string' ? socket.data.userId : undefined,
        event,
      });
    }
  };
}

/** The payload as an object, or null when the client sent nothing, a primitive, or an array. */
export function payloadObject(data: unknown): Record<string, unknown> | null {
  return typeof data === 'object' && data !== null && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : null;
}

/** A string field of an object payload; undefined for anything else. */
export function payloadString(data: unknown, field: string): string | undefined {
  const value = payloadObject(data)?.[field];
  return typeof value === 'string' ? value : undefined;
}

/** An acknowledgement that is called only when the client actually sent a function. */
export function safeAcknowledge<T>(acknowledge: unknown): (response: T) => void {
  return (response: T) => {
    if (typeof acknowledge === 'function') acknowledge(response);
  };
}
