// Sentry 11 replaced `sendDefaultPii` with `dataCollection`, whose defaults collect user info,
// cookies, headers, bodies, database query data, queue job arguments and local variables. This keeps
// the v10 behaviour without opt-in: errors and page addresses reach Sentry, personal and request data
// do not. Query strings are off too, because they hold what people search for.
export const privateSentryDataCollection = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
};

/**
 * Sentry copies every console line into the next report. Ours are the logger's JSON lines, whose
 * context can hold a search or a name someone typed, so they stay in our own logs.
 */
export function dropConsoleBreadcrumb<T extends { category?: string }>(breadcrumb: T): T | null {
  return breadcrumb.category === 'console' ? null : breadcrumb;
}

/**
 * Next.js puts the raw request address on its own request span, query string included, and
 * `urlQueryParams` covers only the addresses Sentry reads itself.
 */
export function stripSpanQuery<T extends { attributes?: Record<string, unknown> }>(span: T): T {
  const target = span.attributes?.['http.target'];
  if (span.attributes && typeof target === 'string') {
    span.attributes['http.target'] = target.split('?')[0];
  }
  return span;
}
