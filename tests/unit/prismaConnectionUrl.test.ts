import { describe, expect, it } from 'vitest';

import { resolvePrismaDatasourceUrl } from '@/lib/prismaConnectionUrl';

describe('resolvePrismaDatasourceUrl', () => {
  it('appends connection_limit when PRISMA_CONNECTION_LIMIT is set on a PostgreSQL URL', () => {
    const resolved = resolvePrismaDatasourceUrl({
      DATABASE_URL: 'postgresql://statly_app:secret@127.0.0.1:5432/statly_fantasy?sslmode=require',
      PRISMA_CONNECTION_LIMIT: '5',
    });

    expect(resolved).toBe(
      'postgresql://statly_app:secret@127.0.0.1:5432/statly_fantasy?sslmode=require&connection_limit=5'
    );
  });

  it('preserves Cloud SQL Unix socket host parameters when adding connection_limit', () => {
    const resolved = resolvePrismaDatasourceUrl({
      DATABASE_URL:
        'postgresql://statly_app:secret@localhost/statly_fantasy?host=/cloudsql/statly-4cbed:australia-southeast2:statly-fantasy-pg16',
      PRISMA_CONNECTION_LIMIT: '5',
    });

    expect(resolved).toContain('host=%2Fcloudsql%2Fstatly-4cbed');
    expect(resolved).toContain('connection_limit=5');
  });

  it('does not override an explicit connection_limit already present in DATABASE_URL', () => {
    const resolved = resolvePrismaDatasourceUrl({
      DATABASE_URL:
        'postgresql://statly_app:secret@localhost:5432/statly_fantasy?connection_limit=9',
      PRISMA_CONNECTION_LIMIT: '5',
    });

    expect(resolved).toBeUndefined();
  });

  it('returns undefined for missing, non-PostgreSQL, or out-of-range connection limits', () => {
    expect(
      resolvePrismaDatasourceUrl({ DATABASE_URL: 'postgresql://localhost/db' })
    ).toBeUndefined();
    expect(
      resolvePrismaDatasourceUrl({
        DATABASE_URL: 'file:./dev.db',
        PRISMA_CONNECTION_LIMIT: '5',
      })
    ).toBeUndefined();
    expect(
      resolvePrismaDatasourceUrl({
        DATABASE_URL: 'postgresql://localhost/db',
        PRISMA_CONNECTION_LIMIT: '0',
      })
    ).toBeUndefined();
    expect(
      resolvePrismaDatasourceUrl({
        DATABASE_URL: 'postgresql://localhost/db',
        PRISMA_CONNECTION_LIMIT: '150',
      })
    ).toBeUndefined();
    expect(
      resolvePrismaDatasourceUrl({
        DATABASE_URL: 'postgresql://localhost/db',
        PRISMA_CONNECTION_LIMIT: 'five',
      })
    ).toBeUndefined();
  });
});
