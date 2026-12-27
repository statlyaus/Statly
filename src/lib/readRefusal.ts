export interface Refusal {
  code: string;
  message: string;
}

/**
 * Reads a failed response body without dropping its code. Routes answer either
 * `{ error: string, code }` or `{ error: { message, code } }`; a body with no code is named by its
 * HTTP status.
 */
export function readRefusal(
  payload: unknown,
  httpStatus: number,
  fallbackMessage: string
): Refusal {
  const body = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const nested = (body.error && typeof body.error === 'object' ? body.error : {}) as Record<
    string,
    unknown
  >;
  const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
  return {
    code: text(body.code) ?? text(nested.code) ?? `HTTP_${httpStatus}`,
    message: text(body.error) ?? text(nested.message) ?? text(body.message) ?? fallbackMessage,
  };
}
