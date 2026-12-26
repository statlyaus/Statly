// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { fetchApi, fetchJson, getApiErrorMessage } from '@/lib/api';
import {
  DEVELOPMENT_AUTH_EMAIL,
  isDevelopmentLogin,
  persistDevelopmentAuthUser,
  resolveLocalDevelopmentAuthPhrase,
} from '@/lib/devAuth';
import { clearSignInExpired, isSignInExpired } from '@/lib/signInExpiry';

const firebaseMocks = vi.hoisted(() => ({
  currentUser: null as null | { getIdToken: (force?: boolean) => Promise<string> },
  restoreSignIn: async () => undefined as void,
}));

vi.mock('@/lib/firebase/clientAuth', () => ({
  auth: {
    get currentUser() {
      return firebaseMocks.currentUser;
    },
    authStateReady: () => firebaseMocks.restoreSignIn(),
  },
}));

describe('fetchApi', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    firebaseMocks.currentUser = null;
    clearSignInExpired();
  });

  it('uses same-origin API paths in the browser even when a local API base env is stale', async () => {
    vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'http://localhost:3000');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        headers: { 'content-type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchApi('leagues/league-1/draft')).resolves.toEqual({ success: true });

    expect(fetchMock).toHaveBeenCalledWith('/api/leagues/league-1/draft', expect.any(Object));
    const [, init] = fetchMock.mock.calls[0];
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
  });

  it('keeps the refusal body on the error, for a caller that needs more than its message', async () => {
    const body = { success: false, error: 'You are already in it.', leagueId: 'league-1' };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(body), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        })
      )
    );

    await expect(fetchApi('leagues/join')).rejects.toMatchObject({
      message: 'You are already in it.',
      status: 400,
      body,
    });
  });

  it('attaches the signed-in development user to internal API requests', async () => {
    vi.stubEnv('NEXT_PUBLIC_STATLY_ENABLE_DEV_AUTH', 'true');
    const localPassphrase = resolveLocalDevelopmentAuthPhrase();

    expect(isDevelopmentLogin(DEVELOPMENT_AUTH_EMAIL, localPassphrase)).toBe(true);
    persistDevelopmentAuthUser();

    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: true }), {
        headers: { 'content-type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await fetchApi('drafts/draft-1/pre-queue');

    const [, init] = fetchMock.mock.calls[0];
    const devToken = ['dev', 'statly-dev-tester'].join(':');
    expect(new Headers(init?.headers).get('Authorization')).toBe(`Bearer ${devToken}`);
  });

  it('reports non-JSON error responses without reading the body twice', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue(
      new Response('Chunk failed to load', {
        status: 500,
        statusText: 'Internal Server Error',
        headers: { 'content-type': 'text/plain' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchApi('user/draft-settings')).rejects.toThrow(
      'Statly could not complete that request. Try again in a moment.'
    );
    expect(warn).toHaveBeenCalledWith(
      'API request failed without a readable body',
      expect.objectContaining({ status: 500, body: 'Chunk failed to load' })
    );
  });

  it.each([
    ['no body', new Response(null, { status: 502, statusText: 'Bad Gateway' })],
    ['an empty object', new Response('{}', { status: 500, statusText: 'Internal Server Error' })],
  ])('shows plain words, never the HTTP status, for a failure with %s', async (_label, answer) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer));

    await expect(fetchApi('leagues')).rejects.toMatchObject({
      message: 'Statly could not complete that request. Try again in a moment.',
      status: answer.status,
    });
  });

  it.each([
    ['a web page', new Response('<html></html>', { headers: { 'content-type': 'text/html' } })],
    ['nothing', new Response('', { headers: { 'content-type': 'application/json' } })],
    ['broken JSON', new Response('{', { headers: { 'content-type': 'application/json' } })],
  ])('shows plain words when a success answers with %s', async (_label, answer) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(answer));

    await expect(fetchApi('leagues')).rejects.toThrow(
      'The answer from Statly could not be read. Refresh the page to check.'
    );
  });

  it('keeps the HTTP status on thrown errors so callers can choose a recovery', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: 'Player already drafted' }), {
          status: 409,
          statusText: 'Conflict',
          headers: { 'content-type': 'application/json' },
        })
      )
    );

    await expect(fetchApi('drafts/draft-1/picks', { method: 'POST' })).rejects.toMatchObject({
      message: 'Player already drafted',
      status: 409,
    });
  });

  it('normalizes legacy and standardized API errors through one contract', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(getApiErrorMessage({ error: 'Legacy failure' }, 400, 'Bad Request')).toBe(
      'Legacy failure'
    );
    expect(
      getApiErrorMessage(
        { success: false, error: { message: 'Unauthorized', code: 'UNAUTHORIZED' } },
        401,
        'Unauthorized'
      )
    ).toBe('Unauthorized');
    expect(warn).toHaveBeenCalledWith(
      'API request failed',
      expect.objectContaining({ status: 401, code: 'UNAUTHORIZED' })
    );
    expect(
      getApiErrorMessage({ message: 'Missing', details: 'leagueId' }, 400, 'Bad Request')
    ).toBe('Missing - leagueId');
  });

  it('lets fetchJson consume the standardized nested error envelope', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: false,
          error: { message: 'League not found', code: 'NOT_FOUND' },
        }),
        { status: 404, statusText: 'Not Found', headers: { 'content-type': 'application/json' } }
      )
    );

    await expect(fetchJson('/api/leagues/missing', { fetcher })).rejects.toThrow(
      /^League not found$/
    );
  });

  it('shows plain words from fetchJson when the failure has no readable body', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetcher = vi.fn().mockResolvedValue(new Response('<html>', { status: 500 }));

    await expect(fetchJson('/api/dashboard/home', { fetcher })).rejects.toThrow(
      'Statly could not complete that request. Try again in a moment.'
    );
  });

  it('refreshes a refused Firebase token once and returns the retried result', async () => {
    firebaseMocks.currentUser = {
      getIdToken: vi.fn(async (force?: boolean) => (force ? 'fresh-token' : 'stale-token')),
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":"Unauthorized"}', { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), {
          headers: { 'content-type': 'application/json' },
        })
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchApi('leagues/league-1/draft')).resolves.toEqual({ success: true });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenLastCalledWith('/api/leagues/league-1/draft', expect.any(Object));
    const [, init] = fetchMock.mock.calls[1];
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer fresh-token');
    expect(isSignInExpired()).toBe(false);
  });

  it('waits for the saved sign-in before calling a refused request expired', async () => {
    firebaseMocks.restoreSignIn = async () => {
      firebaseMocks.currentUser = { getIdToken: async () => 'restored-token' };
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{"error":"Unauthorized"}', { status: 401 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), {
          headers: { 'content-type': 'application/json' },
        })
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchApi('leagues/league-1/draft')).resolves.toEqual({ success: true });

    const [, init] = fetchMock.mock.calls[1];
    expect(new Headers(init?.headers).get('Authorization')).toBe('Bearer restored-token');
    expect(isSignInExpired()).toBe(false);
    firebaseMocks.restoreSignIn = async () => undefined;
  });

  it('reports an expired sign-in and keeps the 401 status when the retry is refused too', async () => {
    firebaseMocks.currentUser = {
      getIdToken: vi.fn(async (force?: boolean) => (force ? 'fresh-token' : 'stale-token')),
    };
    const fetchMock = vi.fn(
      async () =>
        new Response('{"error":"Unauthorized"}', {
          status: 401,
          headers: { 'content-type': 'application/json' },
        })
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchApi('leagues/league-1/draft')).rejects.toMatchObject({ status: 401 });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(isSignInExpired()).toBe(true);
  });
});
