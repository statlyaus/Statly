import { afterEach, describe, expect, it, vi } from 'vitest';

const sentry = vi.hoisted(() => ({
  captureException: vi.fn(),
  captureRouterTransitionStart: vi.fn(),
  init: vi.fn(),
}));

vi.mock('@sentry/nextjs', () => sentry);

async function loadAdapter() {
  return import('@/lib/sentry/clientInstrumentation');
}

async function settle(): Promise<void> {
  await vi.dynamicImportSettled();
  await Promise.resolve();
}

describe('Sentry client adapter boundary', () => {
  afterEach(() => {
    sentry.captureException.mockReset();
    sentry.captureRouterTransitionStart.mockReset();
    sentry.init.mockReset();
    vi.resetModules();
    vi.unstubAllEnvs();
  });

  it('loads and initializes the SDK in production when a DSN is set', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const adapter = await loadAdapter();

    adapter.initializeSentryClient({ dsn: 'https://public@example.invalid/1' });
    expect(adapter.getSentryClient()).toBeNull();
    await settle();

    expect(sentry.init).toHaveBeenCalledTimes(1);
    expect(adapter.getSentryClient()?.init).toBe(sentry.init);

    adapter.captureRouterTransitionStart('/players', 'push');
    expect(sentry.captureRouterTransitionStart).toHaveBeenCalledWith('/players', 'push');
  });

  it('never loads the SDK when no DSN is set', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const adapter = await loadAdapter();

    adapter.initializeSentryClient({ dsn: undefined });
    await settle();
    adapter.captureRouterTransitionStart('/players', 'push');

    expect(adapter.getSentryClient()).toBeNull();
    expect(sentry.init).not.toHaveBeenCalled();
    expect(sentry.captureRouterTransitionStart).not.toHaveBeenCalled();
  });

  it('keeps development SDK-free unless opted in', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('NEXT_PUBLIC_ENABLE_DEVELOPMENT_SENTRY', 'false');
    const adapter = await loadAdapter();

    adapter.initializeSentryClient({ dsn: 'https://public@example.invalid/1' });
    await settle();

    expect(adapter.getSentryClient()).toBeNull();
    expect(sentry.init).not.toHaveBeenCalled();
  });

  it('loads in development when opted in', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('NEXT_PUBLIC_ENABLE_DEVELOPMENT_SENTRY', 'true');
    const adapter = await loadAdapter();

    adapter.initializeSentryClient({ dsn: 'https://public@example.invalid/1' });
    await settle();

    expect(sentry.init).toHaveBeenCalledTimes(1);
  });
});
