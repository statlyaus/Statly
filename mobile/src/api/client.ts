import { isEndedSessionError } from '@/lib/signInExpiry';

import { apiOrigin } from '~/config';
import { auth } from '~/lib/firebase';

const TIMEOUT_MS = 20_000;

/** A refused or failed request, with words fit to show the coach. */
export class ApiError extends Error {
  constructor(
    message: string,
    /** 0 when no answer came back. */
    readonly status: number,
    readonly code?: string,
    readonly details?: string[],
    /** The whole answer, for the few refusals that carry more than words. */
    readonly body: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = 'ApiError';
  }

  get offline(): boolean {
    return this.status === 0;
  }
}

let onSessionEnded: () => void = () => undefined;

/** The auth provider registers here, so a sign-in the server refuses twice signs the app out. */
export function setSessionEndedHandler(handler: () => void): void {
  onSessionEnded = handler;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
}

async function send(path: string, options: RequestOptions, token: string | null) {
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS);
  const cancel = () => timeout.abort();
  if (options.signal?.aborted) cancel();
  options.signal?.addEventListener('abort', cancel);
  try {
    return await fetch(`${apiOrigin}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      // The bearer token is the only credential. A stray cookie must not decide who is asking.
      credentials: 'omit',
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      signal: timeout.signal,
    });
  } catch {
    throw new ApiError('Statly could not be reached. Check your connection and try again.', 0);
  } finally {
    clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
  }
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

/** Routes answer errors as `{ error }`, `{ error: { message, code } }` or `{ message }`. */
export function toApiError(status: number, body: unknown): ApiError {
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const nested =
    record.error && typeof record.error === 'object'
      ? (record.error as Record<string, unknown>)
      : {};
  const details = Array.isArray(record.details)
    ? record.details.filter((detail): detail is string => typeof detail === 'string')
    : undefined;
  const fallback =
    status >= 500
      ? 'Something went wrong at our end. Try again shortly.'
      : 'That did not work. Try again.';
  // A bare status word from a route is no help to a coach.
  const stated = text(record.error) ?? text(nested.message) ?? text(record.message);
  const bare = stated === 'Unauthorized' || stated === 'Forbidden';
  const message =
    status === 401
      ? 'Your sign-in has expired. Sign in again.'
      : status === 403 && bare
        ? 'You do not have access to this.'
        : (details?.[0] ?? stated ?? fallback);
  return new ApiError(message, status, text(record.code) ?? text(nested.code), details, record);
}

/**
 * Send one request as the signed-in coach. Routes authenticate before doing any work, so a request
 * refused with 401 is sent once more with a fresh token, exactly as the site does. Resolves to the
 * route's `data`, or the whole body for the few routes that have none.
 */
export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const user = auth?.currentUser ?? null;
  const token = async (fresh: boolean) => {
    if (!user) return null;
    try {
      return await user.getIdToken(fresh);
    } catch (error) {
      // Only these mean the sign-in is over. A timeout or a busy sign-in service says nothing about it,
      // and signing out would lose whatever the coach has not saved.
      if (!isEndedSessionError(error)) {
        throw new ApiError('Statly could not be reached. Check your connection and try again.', 0);
      }
      onSessionEnded();
      throw toApiError(401, null);
    }
  };

  let response = await send(path, options, await token(false));
  if (response.status === 401 && user) {
    response = await send(path, options, await token(true));
    if (response.status === 401) onSessionEnded();
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw toApiError(response.status, body);
  if (body && typeof body === 'object') {
    if ((body as { success?: unknown }).success === false) throw toApiError(response.status, body);
    if ('data' in body) return (body as { data: T }).data;
  }
  return body as T;
}
