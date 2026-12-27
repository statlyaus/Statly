import { Prisma } from '@prisma/client';

/**
 * Returns true when `error` is a Prisma unique-constraint violation (`P2002`).
 */
export function isPrismaUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/**
 * Duck-typed check for Prisma error objects carrying a known error code (including test stubs).
 */
export function hasPrismaErrorCode(error: unknown, code: string): error is { code: string } {
  return (
    error !== null &&
    typeof error === 'object' &&
    'code' in error &&
    (error as { code?: unknown }).code === code
  );
}
