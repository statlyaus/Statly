const MAX_CONNECTION_LIMIT = 100;

/**
 * Resolve the PostgreSQL datasource URL for PrismaClient, applying an optional
 * `PRISMA_CONNECTION_LIMIT` budget when `DATABASE_URL` does not already set `connection_limit`.
 *
 * Returns `undefined` when no rewrite is needed so Prisma reads `DATABASE_URL` directly.
 */
export function resolvePrismaDatasourceUrl(env: {
  DATABASE_URL?: string;
  PRISMA_CONNECTION_LIMIT?: string;
}): string | undefined {
  const rawUrl = env.DATABASE_URL?.trim();
  const rawLimit = env.PRISMA_CONNECTION_LIMIT?.trim();
  if (!rawUrl || !rawLimit) return undefined;

  if (!/^postgres(?:ql)?:\/\//i.test(rawUrl)) return undefined;

  if (!/^\d+$/.test(rawLimit)) return undefined;
  const limit = Number.parseInt(rawLimit, 10);
  if (limit < 1 || limit > MAX_CONNECTION_LIMIT) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return undefined;
  }

  if (parsed.searchParams.has('connection_limit')) return undefined;
  parsed.searchParams.set('connection_limit', String(limit));
  return parsed.toString();
}
