import { NextResponse } from 'next/server';
import { logger } from './logger';

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  data: T;
  timestamp: string;
  meta?: {
    total?: number;
    page?: number;
    limit?: number;
    [key: string]: unknown;
  };
}

export interface ApiErrorResponse {
  success: false;
  error: {
    message: string;
    code?: string;
    details?: unknown;
  };
  timestamp: string;
}

/**
 * Creates a standardized success response
 */
export function createSuccessResponse<T>(
  data: T,
  meta?: ApiSuccessResponse<T>['meta']
): ApiSuccessResponse<T> {
  return {
    success: true,
    data,
    timestamp: new Date().toISOString(),
    ...(meta && { meta }),
  };
}

/**
 * Creates a standardized error response
 */
export function createErrorResponse(
  message: string,
  code?: string,
  details?: Record<string, unknown>
): ApiErrorResponse {
  return {
    success: false,
    error: {
      message,
      ...(code && { code }),
      ...(details && { details }),
    },
    timestamp: new Date().toISOString(),
  };
}

export const PUBLIC_CACHE_HEADERS: Readonly<Record<string, string>> = {
  'Cache-Control': 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400',
};

export const PRIVATE_NO_STORE_HEADERS: Readonly<Record<string, string>> = {
  'Cache-Control': 'private, no-store',
};

/**
 * Returns a standardized success NextResponse
 */
export function successResponse<T>(
  data: T,
  status = 200,
  meta?: ApiSuccessResponse<T>['meta'],
  headers?: HeadersInit
): NextResponse<ApiSuccessResponse<T>> {
  return NextResponse.json(createSuccessResponse(data, meta), { status, headers });
}

/**
 * Returns a standardized error NextResponse with logging
 */
export function errorResponse(
  message: string,
  status = 500,
  code?: string,
  details?: Record<string, unknown>,
  cause?: Error
): NextResponse<ApiErrorResponse> {
  const response = createErrorResponse(message, code, details);

  if (status >= 500) {
    logger.error(`API Error (${status}): ${message}`, cause, { code, details });
  }

  return NextResponse.json(response, { status });
}

/**
 * Runs a route handler and answers a throw, such as a database outage, with `{ error: message }` and
 * a 500. Without it Next.js replies with no body, which the caller cannot read as JSON. For routes
 * whose errors are a plain string; `message` is shown to people.
 */
export async function withJsonError<Answer extends NextResponse>(
  message: string,
  handler: () => Promise<Answer>
): Promise<Answer | NextResponse<{ error: string }>> {
  try {
    return await handler();
  } catch (error) {
    logger.error(`API Error (500): ${message}`, error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * Common error responses
 */
export const commonErrors = {
  badRequest: (
    message = 'Bad Request',
    details?: Record<string, unknown>
  ): NextResponse<ApiErrorResponse> => errorResponse(message, 400, 'BAD_REQUEST', details),

  unauthorized: (message = 'Unauthorized'): NextResponse<ApiErrorResponse> =>
    errorResponse(message, 401, 'UNAUTHORIZED'),

  forbidden: (message = 'Forbidden'): NextResponse<ApiErrorResponse> =>
    errorResponse(message, 403, 'FORBIDDEN'),

  notFound: (message = 'Not Found'): NextResponse<ApiErrorResponse> =>
    errorResponse(message, 404, 'NOT_FOUND'),

  methodNotAllowed: (message = 'Method Not Allowed'): NextResponse<ApiErrorResponse> =>
    errorResponse(message, 405, 'METHOD_NOT_ALLOWED'),

  unprocessableEntity: (
    message = 'Validation Error',
    details?: Record<string, unknown>
  ): NextResponse<ApiErrorResponse> => errorResponse(message, 422, 'VALIDATION_ERROR', details),

  tooManyRequests: (message = 'Too Many Requests'): NextResponse<ApiErrorResponse> =>
    errorResponse(message, 429, 'RATE_LIMIT'),

  internalServerError: (
    message = 'Internal Server Error',
    details?: Record<string, unknown>,
    cause?: Error
  ): NextResponse<ApiErrorResponse> =>
    errorResponse(message, 500, 'INTERNAL_ERROR', details, cause),

  serviceUnavailable: (message = 'Service Unavailable'): NextResponse<ApiErrorResponse> =>
    errorResponse(message, 503, 'SERVICE_UNAVAILABLE'),
};
