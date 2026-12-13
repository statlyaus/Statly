'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import type { FantasyWeekRange } from '@/lib/basketball/fantasyWeeks';
import type {
  BasketballLeagueDetail,
  BasketballRosterSkip,
  BasketballRosterSpotDto,
  NbaPlayerSearchResult,
} from '@/server/basketball/leagues/basketballLeagueDto';

import { callBasketballApi } from '../shell/basketballApi';
import { formatEasternDate } from '../shell/basketballFormat';
import { OTHER_TEAMS_ANCHOR } from '../shell/TakenPlayersNotice';
import { takenPlayersCheck, takenPlayersSummary } from '../shell/takenPlayers';
import { ELSEWHERE, type RosterActions, type RosterDestination } from './TeamRosterList';

/** A confirmed change, with an Undo for a removal. */
export interface RosterNotice {
  message: string;
  undo?: { label: string; run: () => void };
}

/** The league the server read back, plus what an add skipped or a clear removed. */
type CommandResult = BasketballLeagueDetail & {
  skipped?: BasketballRosterSkip[];
  removed?: number;
};

interface RunCommand {
  playerId: string | null;
  url: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Said once the server confirms; a function reads what the server reported. */
  success: string | ((result: CommandResult) => string);
  /** Element to focus afterwards, when the control used has gone (a moved or removed player). */
  focusAfter?: string;
  undo?: RosterNotice['undo'];
}

export interface RosterTeamGroup {
  key: string;
  teamId: string | null;
  name: string;
  tag: string | null;
  spots: BasketballRosterSpotDto[];
}

export interface RosterChecklistStep {
  title: string;
  detail: string;
  done: boolean;
  href: string;
}

const playerCount = (count: number) => `${count} ${count === 1 ? 'player' : 'players'}`;

/** "Skipped 1 on a team you entered: Marcus Hale (Dev Dunkers)." or ''. */
function skippedMessage(skipped: BasketballRosterSkip[] = []): string {
  if (skipped.length === 0) return '';
  const named = skipped.slice(0, 3).map((skip) => `${skip.fullName} (${skip.teamName})`);
  const more = skipped.length > 3 ? ` and ${skipped.length - 3} more` : '';
  return ` Skipped ${skipped.length} on ${skipped.length === 1 ? 'a team' : 'teams'} you entered: ${named.join(', ')}${more}.`;
}

/** What an add confirmed: players marked as taken (team null) or added to a team, and any skipped. */
function addedMessage(sent: number, teamLabel: string | null, result: CommandResult): string {
  const saved = sent - (result.skipped?.length ?? 0);
  const done =
    teamLabel === null
      ? `Marked ${playerCount(saved)} as taken.`
      : `Added ${playerCount(saved)} to ${teamLabel}.`;
  return `${done}${skippedMessage(result.skipped)}`.trim();
}

export const rosterHeadingId = (key: string) => `bb-roster-${key}`;

export function useBasketballRosterCommands(
  initialLeague: BasketballLeagueDetail,
  week: FantasyWeekRange
) {
  const router = useRouter();
  const [league, setLeague] = useState(initialLeague);
  const [busy, setBusy] = useState<{ playerId: string | null } | null>(null);
  const [notice, setNotice] = useState<RosterNotice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState<string>(initialLeague.myTeamId);

  const base = `/api/basketball/leagues/${encodeURIComponent(league.id)}`;
  const opponentTeamId =
    league.matchups.find(
      (matchup) => matchup.week === week.week && matchup.teamId === league.myTeamId
    )?.opponentTeamId ?? null;
  const teamName = (teamId: string | null) =>
    teamId === null
      ? 'Rostered elsewhere'
      : (league.teams.find((team) => team.id === teamId)?.name ?? 'Unknown team');

  const groups: RosterTeamGroup[] = [
    ...[...league.teams]
      .sort(
        (left, right) =>
          Number(right.isMine) - Number(left.isMine) ||
          Number(right.id === opponentTeamId) - Number(left.id === opponentTeamId) ||
          left.sortOrder - right.sortOrder
      )
      .map((team) => ({
        key: team.id,
        teamId: team.id,
        name: team.name,
        tag: team.isMine ? 'Your team' : team.id === opponentTeamId ? "This week's opponent" : null,
        spots: league.rosterSpots.filter((spot) => spot.teamId === team.id),
      })),
    {
      key: ELSEWHERE,
      teamId: null,
      name: 'Rostered elsewhere',
      tag: null,
      spots: league.rosterSpots.filter((spot) => spot.teamId === null),
    },
  ];
  const destinations: RosterDestination[] = groups.map((group) => ({
    value: group.teamId ?? ELSEWHERE,
    label: group.teamId === null ? 'Rostered elsewhere' : group.name,
  }));
  // Players on other teams have their own section, so Add to only offers entered teams.
  const addTargets = destinations.filter((destination) => destination.value !== ELSEWHERE);
  const targetLabel = teamName(target);

  /** Runs one command; on success shows the league the server read back. Returns an error or null. */
  async function run(command: RunCommand): Promise<string | null> {
    setBusy({ playerId: command.playerId });
    setError(null);
    setNotice(null);
    const result = await callBasketballApi<CommandResult>(
      command.url,
      command.method,
      command.body
    );
    setBusy(null);
    if (!result.ok) {
      const details = Object.values(result.fieldErrors).flat();
      const message = details.length > 0 ? details.join(' ') : result.message;
      setError(message);
      return message;
    }
    const { skipped: _skipped, removed: _removed, ...saved } = result.data;
    setLeague(saved);
    const message =
      typeof command.success === 'function' ? command.success(result.data) : command.success;
    setNotice({ message, undo: command.undo });
    router.refresh();
    const { focusAfter } = command;
    if (focusAfter) requestAnimationFrame(() => document.getElementById(focusAfter)?.focus());
    return null;
  }

  const spotUrl = (spot: BasketballRosterSpotDto) =>
    `${base}/roster/${encodeURIComponent(spot.playerId)}`;
  const disabled = busy !== null;
  const name = (spot: BasketballRosterSpotDto) => spot.player.fullName;

  const actions: RosterActions = {
    move: (spot, teamId) =>
      void run({
        playerId: spot.playerId,
        url: spotUrl(spot),
        method: 'PATCH',
        body: { teamId },
        success: `Moved ${name(spot)} to ${teamName(teamId)}.`,
        focusAfter: rosterHeadingId(spot.teamId ?? ELSEWHERE),
      }),
    setInjuredList: (spot, onInjuredList) =>
      void run({
        playerId: spot.playerId,
        url: spotUrl(spot),
        method: 'PATCH',
        body: { onInjuredList },
        success: `${name(spot)} is ${onInjuredList ? 'on' : 'off'} the injured list.`,
      }),
    setHeldSince: async (spot, acquiredOn) =>
      (await run({
        playerId: spot.playerId,
        url: spotUrl(spot),
        method: 'PATCH',
        body: { acquiredOn },
        success: `${name(spot)} counts from ${formatEasternDate(acquiredOn)}.`,
      })) === null,
    remove: (spot) =>
      void run({
        playerId: spot.playerId,
        url: spotUrl(spot),
        method: 'DELETE',
        success: `Removed ${name(spot)} from ${teamName(spot.teamId)}.`,
        focusAfter: rosterHeadingId(spot.teamId ?? ELSEWHERE),
        // Puts him back exactly as he was: same team, injured-list flag and held-since date.
        undo: {
          label: `Undo removing ${name(spot)}`,
          run: () =>
            void run({
              playerId: spot.playerId,
              url: `${base}/roster`,
              method: 'POST',
              body: {
                entries: [
                  {
                    playerId: spot.playerId,
                    teamId: spot.teamId,
                    onInjuredList: spot.onInjuredList,
                    acquiredOn: spot.acquiredOn,
                  },
                ],
              },
              success: `Put ${name(spot)} back on ${teamName(spot.teamId)}.`,
            }),
        },
      }),
  };

  async function addFromSearch(player: NbaPlayerSearchResult): Promise<boolean> {
    const message = await run({
      playerId: player.id,
      url: `${base}/roster`,
      method: 'POST',
      body: { entries: [{ playerId: player.id, teamId: target }] },
      success: `Added ${player.fullName} to ${targetLabel}.`,
    });
    return message === null;
  }

  function addPlayers(teamId: string | null) {
    return (playerIds: string[]): Promise<string | null> =>
      run({
        playerId: null,
        url: `${base}/roster`,
        method: 'POST',
        body: { entries: playerIds.map((playerId) => ({ playerId, teamId })) },
        success: (result) =>
          addedMessage(playerIds.length, teamId === null ? null : teamName(teamId), result),
      });
  }

  function clearTaken() {
    void run({
      playerId: null,
      url: `${base}/roster/elsewhere`,
      method: 'DELETE',
      success: (result) => `Cleared ${playerCount(result.removed ?? 0)} marked as taken.`,
      focusAfter: rosterHeadingId(ELSEWHERE),
    });
  }

  function saveOpponent(teamId: string | null) {
    const url = `${base}/matchups/${week.week}`;
    void (teamId
      ? run({
          playerId: null,
          url,
          method: 'PUT',
          body: { opponentTeamId: teamId },
          success: `${teamName(teamId)} is your opponent for week ${week.week}.`,
        })
      : run({
          playerId: null,
          url,
          method: 'DELETE',
          success: `Cleared your opponent for week ${week.week}.`,
        }));
  }

  const teamSize = (teamId: string) =>
    league.rosterSpots.filter((spot) => spot.teamId === teamId).length;
  const taken = takenPlayersCheck(league, opponentTeamId);
  const checklist: RosterChecklistStep[] = [
    {
      title: 'Add your team',
      detail: playerCount(teamSize(league.myTeamId)),
      done: teamSize(league.myTeamId) > 0,
      href: '#add-players',
    },
    {
      title: "Add this week's opponent",
      detail: opponentTeamId
        ? `${teamName(opponentTeamId)}: ${playerCount(teamSize(opponentTeamId))}`
        : 'Not set',
      done: opponentTeamId !== null && teamSize(opponentTeamId) > 0,
      href: '#opponent',
    },
    {
      title: 'Paste the players on other teams',
      detail: takenPlayersSummary(taken),
      done: taken.enough,
      href: `#${OTHER_TEAMS_ANCHOR}`,
    },
  ];

  const rosteredOn = (playerId: string) => {
    const spot = league.rosterSpots.find((candidate) => candidate.playerId === playerId);
    return spot ? teamName(spot.teamId) : null;
  };

  return {
    league,
    busy,
    disabled,
    notice,
    error,
    target,
    setTarget,
    targetLabel,
    opponentTeamId,
    groups,
    destinations,
    addTargets,
    actions,
    checklist,
    rosteredOn,
    addFromSearch,
    addPlayers,
    clearTaken,
    saveOpponent,
  };
}
