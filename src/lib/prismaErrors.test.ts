import { Prisma } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { hasPrismaErrorCode, isPrismaUniqueViolation } from './prismaErrors';

describe('prismaErrors', () => {
  it('identifies Prisma P2002 known request errors strictly', () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '6.0.0',
    });
    const p2025 = new Prisma.PrismaClientKnownRequestError('Record not found', {
      code: 'P2025',
      clientVersion: '6.0.0',
    });

    expect(isPrismaUniqueViolation(p2002)).toBe(true);
    expect(isPrismaUniqueViolation(p2025)).toBe(false);
    expect(isPrismaUniqueViolation({ code: 'P2002' })).toBe(false);
    expect(isPrismaUniqueViolation(new Error('P2002'))).toBe(false);
    expect(isPrismaUniqueViolation(null)).toBe(false);
  });

  it('matches both real Prisma errors and duck-typed error objects via hasPrismaErrorCode', () => {
    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: '6.0.0',
    });

    expect(hasPrismaErrorCode(p2002, 'P2002')).toBe(true);
    expect(hasPrismaErrorCode(Object.assign(new Error('unique'), { code: 'P2002' }), 'P2002')).toBe(
      true
    );
    expect(hasPrismaErrorCode({ code: 'P2025' }, 'P2002')).toBe(false);
    expect(hasPrismaErrorCode(null, 'P2002')).toBe(false);
    expect(hasPrismaErrorCode('P2002', 'P2002')).toBe(false);
  });
});
