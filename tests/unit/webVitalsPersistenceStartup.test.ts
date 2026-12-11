import { describe, expect, it, vi } from 'vitest';

// Importing Firebase Admin throws when no Firebase project id is set. The web-vitals worker must
// still start, so persistence loads it on the first Firestore write, not at import.
vi.mock('@/lib/firebaseAdmin', () => {
  throw new Error('[firebaseAdmin] Missing Firebase projectId.');
});
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

describe('web-vitals persistence start-up', () => {
  it('loads and builds a writer without a Firebase project id', async () => {
    const { getWebVitalsWriter } = await import('@/services/webVitalsPersistence');
    expect(getWebVitalsWriter()).toHaveProperty('writeMany');
  });
});
