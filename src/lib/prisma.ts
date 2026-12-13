import { PrismaClient } from '@prisma/client';

import { resolvePrismaDatasourceUrl } from './prismaConnectionUrl';

// Prevent multiple instances of Prisma Client in development
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  const datasourceUrl = resolvePrismaDatasourceUrl({
    DATABASE_URL: process.env.DATABASE_URL,
    PRISMA_CONNECTION_LIMIT: process.env.PRISMA_CONNECTION_LIMIT,
  });
  return datasourceUrl
    ? new PrismaClient({ datasources: { db: { url: datasourceUrl } } })
    : new PrismaClient();
}

export const prisma = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
