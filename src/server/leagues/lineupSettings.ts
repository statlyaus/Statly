import type { ActiveLineupSlot, LineupSlotSettings } from './scoringTypes';

export const ACTIVE_LINEUP_SLOTS = [
  'FWD',
  'DEF',
  'MID',
  'RUC',
  'UTIL',
] as const satisfies readonly ActiveLineupSlot[];

export const DEFAULT_ACTIVE_LINEUP_SLOTS: LineupSlotSettings = {
  FWD: 5,
  DEF: 5,
  MID: 5,
  RUC: 1,
  UTIL: 3,
};

/** The most slots one lineup position can have; the settings form uses the same cap. */
export const MAX_LINEUP_SLOTS = 20;

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0;
}

export function normalizeLineupSlots(input: unknown): LineupSlotSettings {
  if (!input || typeof input !== 'object') return DEFAULT_ACTIVE_LINEUP_SLOTS;

  const source = input as Partial<Record<ActiveLineupSlot, unknown>>;
  const normalized: LineupSlotSettings = { ...DEFAULT_ACTIVE_LINEUP_SLOTS };
  let hasAnyValidValue = false;

  for (const slot of ACTIVE_LINEUP_SLOTS) {
    if (isPositiveInteger(source[slot])) {
      normalized[slot] = source[slot];
      hasAnyValidValue = true;
    }
  }

  return hasAnyValidValue ? normalized : DEFAULT_ACTIVE_LINEUP_SLOTS;
}

/**
 * Why a requested lineup cannot be saved, or null when it can. A slot count the request leaves as
 * stored is accepted as is, so a league saved before the cap can still save its other settings.
 */
export function lineupSlotsInputError(input: unknown, stored: LineupSlotSettings): string | null {
  const message = `Each lineup position needs a whole number of slots from 1 to ${MAX_LINEUP_SLOTS}`;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return message;

  const source = input as Partial<Record<ActiveLineupSlot, unknown>>;
  for (const slot of ACTIVE_LINEUP_SLOTS) {
    const value = source[slot];
    if (value === undefined || value === stored[slot]) continue;
    if (!isPositiveInteger(value) || value > MAX_LINEUP_SLOTS) return message;
  }
  return null;
}

export function totalActiveLineupSlots(slots: LineupSlotSettings): number {
  return ACTIVE_LINEUP_SLOTS.reduce((total, slot) => total + slots[slot], 0);
}
