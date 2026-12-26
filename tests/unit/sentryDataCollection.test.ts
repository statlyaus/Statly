import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as Sentry from '@sentry/nextjs';
import { afterAll, describe, expect, it } from 'vitest';

import {
  dropConsoleBreadcrumb,
  privateSentryDataCollection,
  stripSpanQuery,
} from '@/lib/sentry/dataCollection';

describe('Sentry data collection', () => {
  afterAll(() => Sentry.close());

  it('keeps personal and request data out of Sentry, as sendDefaultPii: false did in v10', () => {
    expect(privateSentryDataCollection).toEqual({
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
    });
  });

  it('sends no search text, log line, cookie or header with an error or a request timing', async () => {
    // Records what would go over the network, and sends nothing.
    const items: { type?: string; payload: Record<string, unknown> }[] = [];
    Sentry.init({
      dsn: 'https://key@sentry.example/1',
      tracesSampleRate: 1,
      dataCollection: privateSentryDataCollection,
      beforeBreadcrumb: dropConsoleBreadcrumb,
      beforeSendSpan: stripSpanQuery,
      transport: () => ({
        send: async (envelope: unknown) => {
          const [, sentItems] = envelope as [
            unknown,
            [{ type?: string }, Record<string, unknown>][],
          ];
          for (const [{ type }, payload] of sentItems) items.push({ type, payload });
          return {};
        },
        flush: async () => true,
      }),
    });

    Sentry.withIsolationScope((scope) => {
      scope.setSDKProcessingMetadata({
        normalizedRequest: {
          url: 'https://statly.example/api/players/search?q=typed-in-url',
          query_string: 'q=typed-in-url',
          method: 'GET',
          headers: { cookie: 'session=secret-cookie', 'user-agent': 'a-browser' },
        },
      });
      // Next.js sets this attribute on every request span.
      const attributes = { 'http.target': '/api/players/search?q=typed-in-url' };
      Sentry.startSpan({ name: 'GET /api/players/search', attributes }, () => {
        console.error(JSON.stringify({ context: { query: 'typed-in-log' } }));
        Sentry.addBreadcrumb({ category: 'job', message: 'kept' });
        Sentry.captureException(new Error('search failed'));
      });
    });
    await Sentry.flush(2000);

    const event = items.find((item) => item.type === 'event');
    const spans = items.filter((item) => item.type === 'span');
    expect(event).toBeDefined();
    expect(spans).not.toHaveLength(0);
    // The stack trace quotes this test's own source, so it is left out of the search.
    const sent = JSON.stringify([{ ...event?.payload, exception: undefined }, spans]);
    expect(sent).toContain('/api/players/search');
    expect(sent).toContain('kept');
    expect(sent).not.toMatch(/typed-in-url|typed-in-log|secret-cookie|a-browser/);
  });

  it.each(['src/sentry.server.config.ts', 'src/sentry.edge.config.ts'])(
    '%s always passes the private data collection',
    (file) => {
      const source = readFileSync(join(process.cwd(), file), 'utf8');

      expect(source).toContain('dataCollection: privateSentryDataCollection');
      expect(source).toContain('beforeBreadcrumb: dropConsoleBreadcrumb');
      expect(source).toContain('beforeSendSpan: stripSpanQuery');
    }
  );

  it('the browser uses Sentry defaults only when personal data is opted in', () => {
    const source = readFileSync(join(process.cwd(), 'src/instrumentation-client.ts'), 'utf8');

    expect(source).not.toContain('sendDefaultPii');
    expect(source).toContain('beforeBreadcrumb: dropConsoleBreadcrumb');
    expect(source).toMatch(
      /dataCollection:\s*sendPersonalData \? undefined : privateSentryDataCollection/
    );
  });
});
