import type { QueryClient } from '@tanstack/react-query';

import { normalizeOvernightPauseWindow } from '@/lib/draftQuietHours';
import { isSlowDraftPickSeconds } from '@/lib/draftSettings';

import { api } from '~/api/client';

import type { DraftBoard, DraftRoom } from './draftModel';
import type {
  DraftBoardPick,
  DraftPickAnswer,
  DraftPicksAnswer,
  DraftPlayersAnswer,
  DraftQueueAnswer,
  DraftRoomAnswer,
  LeagueDraftAnswer,
  LeagueDraftSettingsAnswer,
} from './draftTypes';

export const draftKeys = {
  room: (draftId: string) => ['draft', draftId, 'room'] as const,
  board: (draftId: string) => ['draft', draftId, 'board'] as const,
  players: (draftId: string) => ['draft', draftId, 'players'] as const,
  queue: (draftId: string) => ['draft', draftId, 'queue'] as const,
};

const path = (draftId: string) => `/api/drafts/${encodeURIComponent(draftId)}`;

export async function loadRoom(draftId: string, signal?: AbortSignal): Promise<DraftRoom> {
  const draft = await api<DraftRoomAnswer>(path(draftId), { signal });
  const league = `/api/leagues/${encodeURIComponent(draft.leagueId)}`;
  const [leagueDraft, settings] = await Promise.all([
    api<LeagueDraftAnswer>(`${league}/draft`, { signal }),
    api<LeagueDraftSettingsAnswer>(`${league}/settings`, { signal }),
  ]);
  const current = leagueDraft.draft?.id === draft.id ? leagueDraft.draft : null;
  const teamNames = new Map(current?.order.map((team) => [team.id, team.teamName]));
  return {
    id: draft.id,
    leagueId: draft.leagueId,
    leagueName: leagueDraft.league.name,
    draftType: draft.draftType,
    pickSeconds: draft.timePerPick,
    status: draft.status,
    totalPicks: draft.totalPicks,
    teams: draft.participants.map(({ slot, member }) => ({
      slot,
      memberId: member.id,
      userId: member.userId,
      name: teamNames.get(member.id) ?? member.displayName,
    })),
    pickOwnerships: draft.pickOwnerships,
    managerUserIds: draft.managerUserIds,
    blockers: draft.draftReadiness.blockers,
    startAt: current?.startAt ?? null,
    timeZone: settings.draft.timeZone,
    overnightPause: isSlowDraftPickSeconds(draft.timePerPick)
      ? normalizeOvernightPauseWindow(
          settings.draft.overnightPauseStartHour,
          settings.draft.overnightPauseEndHour
        )
      : null,
    limits: settings.roster.positionLimits,
    memberCount: leagueDraft.memberCount,
    maxTeams: leagueDraft.maxTeams,
  };
}

const PICKS_PAGE = 200;

/**
 * Every saved pick with the turn and clock they lead to. The state is the one read with the last
 * page; a pick undone between two pages sends an event, which loads the board again.
 */
export async function loadBoard(
  client: QueryClient,
  draftId: string,
  signal?: AbortSignal
): Promise<DraftBoard> {
  const picks: DraftBoardPick[] = [];
  let answer: DraftPicksAnswer;
  let page = 0;
  do {
    page += 1;
    answer = await api<DraftPicksAnswer>(
      `${path(draftId)}/picks?page=${page}&pageSize=${PICKS_PAGE}`,
      { signal }
    );
    picks.push(...answer.picks);
  } while (answer.pagination.hasMore);
  const { eventSequence, status, currentPick, clock } = answer.draftState;

  // Events may have moved the board on while this was being read.
  const shown = client.getQueryData<DraftBoard>(draftKeys.board(draftId));
  if (shown && shown.sequence > eventSequence) return shown;
  return {
    sequence: eventSequence,
    status,
    currentPick,
    clock,
    clockOffset: Date.now() - Date.parse(clock.serverNow),
    picks,
  };
}

/** The whole pool in one answer, as on the site: a pick between two pages would lose a player. */
const PLAYERS_PAGE = 1000;

/** The whole pool: ratings only sort correctly across every player. */
export async function loadPlayers(
  draftId: string,
  signal?: AbortSignal
): Promise<DraftPlayersAnswer> {
  const load = (page: number) =>
    api<DraftPlayersAnswer>(`${path(draftId)}/players?page=${page}&pageSize=${PLAYERS_PAGE}`, {
      signal,
    });
  const first = await load(1);
  const pages = Math.ceil(first.draftReadiness.playerPool.availableCount / PLAYERS_PAGE);
  const rest = first.pagination.hasMore
    ? await Promise.all(Array.from({ length: pages - 1 }, (_, index) => load(index + 2)))
    : [];
  // A pick made between two pages can repeat a player.
  const players = new Map(
    [first, ...rest].flatMap((answer) => answer.players).map((player) => [player.id, player])
  );
  return { ...first, players: [...players.values()] };
}

export async function loadQueue(draftId: string, signal?: AbortSignal) {
  return (await api<DraftQueueAnswer>(`${path(draftId)}/pre-queue`, { signal })).queue;
}

/** `basePlayerIds` is the list the change was made on, so the server keeps changes from elsewhere. */
export async function saveQueue(
  draftId: string,
  playerIds: readonly string[],
  basePlayerIds: readonly string[]
) {
  const queue = playerIds.map((playerId, index) => ({ playerId, rank: index + 1 }));
  const answer = await api<DraftQueueAnswer>(`${path(draftId)}/pre-queue`, {
    method: 'PUT',
    body: { queue, basePlayerIds },
  });
  return answer.queue;
}

/** `overall` is the pick the coach was looking at, so a late tap cannot spend their next turn. */
export function makePick(draftId: string, playerId: string, overall: number) {
  return api<DraftPickAnswer>(`${path(draftId)}/picks`, {
    method: 'POST',
    body: { playerId, expectedOverall: overall },
  });
}

export function runDraft(draftId: string, action: 'start' | 'pause' | 'resume') {
  return api<unknown>(`${path(draftId)}/${action}`, { method: 'POST' });
}

/** Makes a pick whose clock ran out. The server refuses it if the clock has moved on. */
export function makeOverduePick(draftId: string, clockRevision: number) {
  return api<unknown>(`${path(draftId)}/auto-pick`, {
    method: 'POST',
    body: { expectedSchedulingVersion: clockRevision },
  });
}
