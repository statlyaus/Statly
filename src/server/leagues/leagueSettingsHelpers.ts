import type { Prisma } from '@prisma/client';

import { isLeagueScoringMode, type LeagueScoringMode, type TradeReview } from '@/types/leagues';

export type DraftTypeValue = 'SNAKE' | 'LINEAR';

export function getNestedValue(source: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (key in source) return source[key];
  }

  return undefined;
}

export function normalizeLeagueScoringMode(
  value: unknown,
  fallback: LeagueScoringMode
): LeagueScoringMode {
  return isLeagueScoringMode(value) ? value : fallback;
}

export function normalizeFixtureGenerationMode(value: unknown): 'AUTOMATIC' | 'MANUAL' {
  return value === 'MANUAL' ? 'MANUAL' : 'AUTOMATIC';
}

export function normalizeDraftType(value: unknown, fallback: DraftTypeValue): DraftTypeValue {
  return String(value ?? fallback)
    .trim()
    .toUpperCase() === 'LINEAR'
    ? 'LINEAR'
    : 'SNAKE';
}

export function normalizeTradeReview(value: unknown, fallback: TradeReview = 'none'): TradeReview {
  const normalized = String(value ?? fallback)
    .trim()
    .toLowerCase();
  if (normalized === 'admin' || normalized === 'veto') return normalized;
  return 'none';
}

export function toPrismaTradeReview(value: TradeReview): 'NONE' | 'ADMIN' | 'VETO' {
  return value.toUpperCase() as 'NONE' | 'ADMIN' | 'VETO';
}

export function parseOptionalDate(value: unknown): Date | undefined | null {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim().length === 0) return null;

  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function firstDefinedValue(...values: unknown[]): unknown {
  return values.find((value) => value !== undefined);
}

export function parseOptionalInteger(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? Math.floor(parsed) : undefined;
}

export interface ParsedTradeSettingsUpdate {
  tradeLimit?: number;
  tradeReview?: TradeReview;
  tradeDeadline?: Date | null;
  offerExpiryHours?: number;
  reviewHours?: number;
  vetoThreshold?: number;
}

export type TradeSettingsParseResult =
  { ok: true; data: ParsedTradeSettingsUpdate } | { ok: false; error: string };

export function parseTradeSettingsUpdate(
  tradeInput: Record<string, unknown>
): TradeSettingsParseResult {
  const ranges = [
    ['tradeLimit', 0, 100, 'Trade limit must be between 0 and 100'],
    ['offerExpiryHours', 1, 336, 'Trade offer expiry must be between 1 and 336 hours'],
    ['reviewHours', 1, 336, 'Trade review window must be between 1 and 336 hours'],
    ['vetoThreshold', 1, 20, 'Trade veto threshold must be between 1 and 20'],
  ] as const;
  const parsedIntegers: Partial<
    Record<'tradeLimit' | 'offerExpiryHours' | 'reviewHours' | 'vetoThreshold', number>
  > = {};

  for (const [key, minimum, maximum, error] of ranges) {
    const input = tradeInput[key];
    if (input === undefined) continue;

    const isIntegerInput =
      (typeof input === 'number' && Number.isInteger(input)) ||
      (typeof input === 'string' && /^-?\d+$/.test(input.trim()));
    const parsed = parseOptionalInteger(input);
    if (!isIntegerInput || parsed === undefined || parsed < minimum || parsed > maximum) {
      return { ok: false, error };
    }
    parsedIntegers[key] = parsed;
  }

  let tradeReview: TradeReview | undefined;
  if (tradeInput.tradeReview !== undefined) {
    const normalized = String(tradeInput.tradeReview).trim().toLowerCase();
    if (!['none', 'admin', 'veto'].includes(normalized)) {
      return { ok: false, error: 'Trade review must be none, admin, or veto' };
    }
    tradeReview = normalized as TradeReview;
  }

  let tradeDeadline: Date | null | undefined;
  if (
    tradeInput.tradeDeadline === null ||
    (typeof tradeInput.tradeDeadline === 'string' && tradeInput.tradeDeadline.trim().length === 0)
  ) {
    tradeDeadline = null;
  } else if (tradeInput.tradeDeadline !== undefined) {
    tradeDeadline = parseOptionalDate(tradeInput.tradeDeadline);
    if (tradeDeadline === null) {
      return { ok: false, error: 'Invalid trade deadline' };
    }
  }

  return {
    ok: true,
    data: {
      ...parsedIntegers,
      ...(tradeReview !== undefined ? { tradeReview } : {}),
      ...(tradeDeadline !== undefined ? { tradeDeadline } : {}),
    },
  };
}

export function sameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

// Active members, for the Bloodsucker picker. Prisma ids, because the setting stores a Prisma id.
export const BLOODSUCKER_CANDIDATES = {
  where: { isActive: true },
  orderBy: { joinedAt: 'asc' },
  select: { id: true, teamName: true, isActive: true, status: true },
} satisfies Prisma.League$membersArgs;
