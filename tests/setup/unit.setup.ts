import type {} from '@testing-library/jest-dom/vitest';
import { afterEach, beforeAll, vi } from 'vitest';

// The DOM matchers take about 0.07 seconds a file to load, and most files run in Node with no DOM.
if (typeof document !== 'undefined') await import('@testing-library/jest-dom/vitest');

vi.mock('server-only', () => ({}));

// next/font only runs inside Next. Each typeface the app asks for gets a stand-in class.
vi.mock('next/font/google', () => {
  const font = () => ({ className: 'font', variable: 'font' });
  return {
    Caveat: font,
    Geist: font,
    Inter: font,
    Newsreader: font,
    Oswald: font,
    Permanent_Marker: font,
    Saira: font,
  };
});

// Constructing a PrismaClient loads the native query engine immediately, without a query. Inside a
// Vitest worker that has aborted the whole unit run (#809), so the unit tier never constructs one.
// Modules that import the shared client get one that throws on first use; a test that needs it
// injects a fake or mocks '@/lib/prisma' itself, which overrides this.
vi.mock('@/lib/prisma', () => ({
  prisma: new Proxy(
    {},
    {
      get(_target, property) {
        // Leave symbols and `then` unanswered so matchers, formatters and `await` can inspect it.
        if (typeof property === 'symbol' || property === 'then') return undefined;
        throw new Error(
          `Unit tests must not use the shared Prisma client (prisma.${property}). Inject a fake ` +
            "client, vi.mock('@/lib/prisma'), or move the test to tests/integration."
        );
      },
    }
  ),
}));

vi.mock('@prisma/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@prisma/client')>();
  class UnitTierPrismaClient {
    constructor() {
      throw new Error(
        'Unit tests must not construct a PrismaClient. vi.mock the module that imports ' +
          '@/lib/prisma, or move the test to tests/integration.'
      );
    }
  }
  return { ...actual, PrismaClient: UnitTierPrismaClient };
});

beforeAll(() => {
  vi.stubGlobal('fetch', () => {
    throw new Error('Network calls are disabled in unit tests. Mock them.');
  });
});

// Mocks first. A spy on a timer made under fake timers restores the fake one, so restoring it after
// useRealTimers() leaves every later test in the file with a timer that never fires. A file that
// spies on a timer calls useFakeTimers() before the spy and leaves useRealTimers() to this hook:
// its own afterEach would run first, and spy.mockRestore() does not stop the second restore here.
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});
