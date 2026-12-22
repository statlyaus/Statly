import type { TippingMissedTipRule } from '@prisma/client';

import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { GauntletView } from '@/server/tipping/gauntlet';
import type { TippingRoundView } from '@/server/tipping/readModels';

const CONNECTION_ERROR = 'Check your connection and try again.';

export type TippingActionResult<T = undefined> =
  { readonly ok: true; readonly data: T } | { readonly ok: false; readonly error: string };

export type TipRefusalReason = 'locked' | 'club-not-playing' | 'not-in-round';

export interface SaveRoundTipsInput {
  readonly season: number;
  readonly round: number;
  readonly tips: readonly {
    readonly matchUid: string;
    readonly pickedClub: string | null | undefined;
    readonly margin: number | null;
  }[];
}

export interface SaveRoundTipsData {
  readonly saved: readonly { readonly matchUid: string }[];
  readonly refused: readonly { readonly matchUid: string; readonly reason: TipRefusalReason }[];
  readonly round: TippingRoundView | null;
}

export interface JoinTippingCompInput {
  readonly code: string;
  readonly displayName: string;
}

export interface CreateTippingCompInput {
  readonly name: string;
  readonly displayName: string;
  readonly missedTip: TippingMissedTipRule;
  readonly perfectRoundBonus: number;
  readonly jokerEnabled?: boolean;
}

export interface UpdateTippingCompInput {
  readonly name?: string;
  readonly missedTip?: TippingMissedTipRule;
  readonly perfectRoundBonus?: number;
  readonly jokerEnabled?: boolean;
}

export interface SaveGauntletPickInput {
  readonly season: number;
  readonly round: number;
  readonly matchUid: string;
  readonly pickedClub: string;
}

async function requestJson<T>(
  url: string,
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  body?: unknown,
  fallbackError = CONNECTION_ERROR
): Promise<TippingActionResult<T>> {
  try {
    const response = await authenticatedFetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await response.json().catch(() => null)) as
      { success: true; data: T } | { success: false; error?: string } | null;
    if (!response.ok || !json || !json.success) {
      return {
        ok: false,
        error: json && !json.success && json.error ? json.error : fallbackError,
      };
    }
    return { ok: true, data: json.data };
  } catch {
    return { ok: false, error: CONNECTION_ERROR };
  }
}

export function saveRoundTips(
  input: SaveRoundTipsInput
): Promise<TippingActionResult<SaveRoundTipsData>> {
  return requestJson<SaveRoundTipsData>(
    `/api/tipping/rounds/${input.season}/${input.round}`,
    'PUT',
    { tips: input.tips },
    `Nothing changed. ${CONNECTION_ERROR}`
  );
}

export function joinTippingComp(
  input: JoinTippingCompInput
): Promise<TippingActionResult<{ id: string }>> {
  return requestJson<{ id: string }>('/api/tipping/comps/join', 'POST', input);
}

export function createTippingComp(
  input: CreateTippingCompInput
): Promise<TippingActionResult<{ id: string }>> {
  return requestJson<{ id: string }>(
    '/api/tipping/comps',
    'POST',
    input,
    `Nothing was saved. ${CONNECTION_ERROR}`
  );
}

export function updateTippingComp(
  compId: string,
  changes: UpdateTippingCompInput
): Promise<TippingActionResult<unknown>> {
  return requestJson(`/api/tipping/comps/${encodeURIComponent(compId)}`, 'PATCH', changes);
}

export function rotateTippingCompInvite(compId: string): Promise<TippingActionResult<unknown>> {
  return requestJson(`/api/tipping/comps/${encodeURIComponent(compId)}/invite/rotate`, 'POST');
}

export function removeTippingCompMember(
  compId: string,
  userId: string
): Promise<TippingActionResult<unknown>> {
  return requestJson(
    `/api/tipping/comps/${encodeURIComponent(compId)}/members/${encodeURIComponent(userId)}`,
    'DELETE'
  );
}

export function renewTippingComp(
  compId: string,
  input: { readonly name?: string } = {}
): Promise<TippingActionResult<{ id: string; season: number; created: boolean }>> {
  return requestJson(
    `/api/tipping/comps/${encodeURIComponent(compId)}/renew`,
    'POST',
    input,
    `Nothing was saved. ${CONNECTION_ERROR}`
  );
}

export function leaveTippingComp(compId: string): Promise<TippingActionResult<unknown>> {
  return requestJson(`/api/tipping/comps/${encodeURIComponent(compId)}/leave`, 'POST');
}

export function setTippingJokerRound(input: {
  readonly season: number;
  readonly round: number;
}): Promise<TippingActionResult<{ season: number; round: number }>> {
  return requestJson('/api/tipping/joker', 'PUT', input, 'Joker could not be updated. Try again.');
}

export function clearTippingJokerRound(input: {
  readonly season: number;
}): Promise<TippingActionResult<{ season: number; cleared: boolean }>> {
  return requestJson(
    '/api/tipping/joker',
    'DELETE',
    input,
    'Joker could not be updated. Try again.'
  );
}

export function saveGauntletPick(
  input: SaveGauntletPickInput
): Promise<TippingActionResult<{ gauntlet: GauntletView | null }>> {
  return requestJson(
    '/api/tipping/gauntlet',
    'PUT',
    input,
    `Gauntlet pick not saved. ${CONNECTION_ERROR}`
  );
}
