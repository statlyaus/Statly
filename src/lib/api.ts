// Callers show these messages to people, so the status, code and body go to the console instead.
export const REQUEST_FAILED_MESSAGE =
  'Statly could not complete that request. Try again in a moment.';
const UNREADABLE_ANSWER_MESSAGE =
  'The answer from Statly could not be read. Refresh the page to check.';

export function getApiErrorMessage(errorData: unknown, status: number, statusText: string): string {
  const body =
    typeof errorData === 'object' && errorData !== null
      ? (errorData as Record<string, unknown>)
      : {};
  const errorField = body.error;
  const nestedError =
    typeof errorField === 'object' && errorField !== null
      ? (errorField as Record<string, unknown>)
      : undefined;
  const nestedMessage =
    typeof nestedError?.message === 'string'
      ? nestedError.message
      : typeof errorField === 'string'
        ? errorField
        : undefined;
  const topLevelMessage = typeof body.message === 'string' ? body.message : undefined;
  const topLevelDetails = typeof body.details === 'string' ? body.details : undefined;
  const nestedCode = typeof nestedError?.code === 'string' ? nestedError.code : undefined;
  const messages = [
    nestedMessage,
    topLevelMessage !== nestedMessage ? topLevelMessage : undefined,
    topLevelDetails,
  ].filter((message): message is string => Boolean(message));

  if (nestedCode || messages.length === 0) {
    console.warn('API request failed', { status, statusText, code: nestedCode });
  }
  return Array.from(new Set(messages)).join(' - ') || REQUEST_FAILED_MESSAGE;
}

interface FetchJsonInit extends RequestInit {
  fetcher?: (input: RequestInfo | URL, init?: RequestInit, userId?: string) => Promise<Response>;
  userId?: string;
}

export async function fetchJson<T>(input: RequestInfo | URL, init?: FetchJsonInit): Promise<T> {
  const { fetcher = fetch, userId, ...requestInit } = init ?? {};
  const response = await fetcher(input, requestInit, userId);
  if (!response.ok) {
    let message = REQUEST_FAILED_MESSAGE;
    try {
      message = getApiErrorMessage(await response.json(), response.status, response.statusText);
    } catch {
      console.warn('API request failed without a readable body', { status: response.status });
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}

// src/lib/api.ts

import { readStoredDevelopmentAuthUserId } from '@/lib/devAuth';

/**
 * The draft room picks its recovery by status and message (409 conflict, 400 refused). `body` is the
 * parsed error response, for a caller that needs more than its message.
 */
function withHttpStatus(
  error: Error,
  status: number,
  body?: unknown
): Error & { status: number; body?: unknown } {
  return Object.assign(error, { status, ...(body === undefined ? {} : { body }) });
}

/**
 * Send a request with the caller's credential.
 *
 * In the browser the shared sign-in handler attaches the Firebase ID token (or the development
 * credential), refreshes it once on a 401 and raises the "sign in again" prompt when that fails.
 * It is imported dynamically so this module stays importable from the server, where there is no
 * client credential to attach.
 */
async function sendWithCredential(
  url: string,
  options: RequestInit,
  headers: Headers
): Promise<Response> {
  const send = (sendHeaders: Headers) => fetch(url, { ...options, headers: sendHeaders });
  if (typeof window === 'undefined') return send(headers);

  let recovery: typeof import('@/lib/authenticatedFetch') | undefined;
  try {
    recovery = await import('@/lib/authenticatedFetch');
  } catch {
    // A credential is optional at this layer. A gated route answers 401 and the caller decides.
    return send(headers);
  }
  return recovery.fetchWithSignInRecovery(
    send,
    headers,
    readStoredDevelopmentAuthUserId() ?? undefined
  );
}

/**
 * A reusable fetch wrapper for making API calls.
 * This function should be exported so it can be used in other files.
 */
export async function fetchApi(endpoint: string, options: RequestInit = {}) {
  const base =
    typeof window === 'undefined'
      ? (process.env.NEXT_PUBLIC_API_BASE_URL || '').replace(/\/$/, '')
      : '';

  // Validate endpoint doesn't contain protocol or path traversal
  if (/^https?:\/\//i.test(endpoint) || endpoint.includes('..')) {
    throw new Error('Invalid endpoint format');
  }
  // Normalize endpoint: allow callers to pass 'users', '/users', 'api/users', or '/api/users'
  const normalized = String(endpoint)
    .replace(/^\/?api\/?/, '')
    .replace(/^\//, '');
  const path = `/api/${normalized}`;
  const url = base ? `${base}${path}` : path;
  const headers = new Headers(options.headers);

  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await sendWithCredential(url, options, headers);

  if (!response.ok) {
    // Accept a variety of error shapes:
    // - { error: string }
    // - { message: string }
    // - { details: string }
    // - { error: { message: string, code?: string } }
    // - { success: false, error: { message, code, details }, timestamp }
    let errorData: unknown = null;
    let responseText = '';
    try {
      responseText = await response.text();
      errorData = responseText.trim() ? JSON.parse(responseText) : null;
    } catch (_parseError) {
      console.warn('API request failed without a readable body', {
        status: response.status,
        statusText: response.statusText,
        body: responseText.trim().slice(0, 200),
      });
      throw withHttpStatus(new Error(REQUEST_FAILED_MESSAGE), response.status);
    }

    throw withHttpStatus(
      new Error(getApiErrorMessage(errorData, response.status, response.statusText)),
      response.status,
      errorData
    );
  }

  // Check if response has content
  const contentType = response.headers.get('content-type');
  if (!contentType || !contentType.includes('application/json')) {
    console.error('Expected a JSON response', { status: response.status, contentType });
    throw new Error(UNREADABLE_ANSWER_MESSAGE);
  }

  // Get response text first to check if it's empty
  const responseText = await response.text();
  if (!responseText.trim()) {
    console.error('Received an empty JSON response', { status: response.status });
    throw new Error(UNREADABLE_ANSWER_MESSAGE);
  }

  try {
    return JSON.parse(responseText);
  } catch (_parseError) {
    console.error('Failed to parse JSON response:', responseText);
    throw new Error(UNREADABLE_ANSWER_MESSAGE);
  }
}
