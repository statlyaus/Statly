import 'server-only';

import { prisma } from '@/lib/prisma';
import {
  TEAM_SYMBOL_FRAMING_SELECT,
  teamLogoFramingFields,
  type TeamSymbolFraming,
} from '@/lib/teamSymbol';

import { getLeagueMembershipAccess, isActivePrismaMembership } from './membership';

export interface LeagueTeamRosterPlayer {
  id: string;
  name: string;
  club: string;
  position: string;
}

export interface LeagueTeamRoster {
  memberId: string;
  teamName: string;
  teamLogoUrl: string | null;
  /** Only when the owner moved or zoomed the symbol in team settings. */
  teamLogoFraming?: TeamSymbolFraming;
  /** The viewer coaches this team. */
  isYours: boolean;
  players: LeagueTeamRosterPlayer[];
}

export type LeagueTeamRosterResult =
  | { ok: true; roster: LeagueTeamRoster }
  | { ok: false; status: 'unauthorized' | 'forbidden' | 'not-found' };

export async function loadAuthorizedLeagueTeamRoster({
  leagueId,
  memberId,
  viewerUserId,
}: {
  leagueId: string;
  memberId: string;
  viewerUserId: string | null;
}): Promise<LeagueTeamRosterResult> {
  if (!viewerUserId) return { ok: false, status: 'unauthorized' };

  const access = await getLeagueMembershipAccess(leagueId, viewerUserId);
  if (!access.isMember) return { ok: false, status: 'forbidden' };

  const member = await prisma.leagueMember.findFirst({
    where: { id: memberId, leagueId },
    select: {
      id: true,
      teamName: true,
      teamLogoUrl: true,
      ...TEAM_SYMBOL_FRAMING_SELECT,
      isActive: true,
      status: true,
      rosterPlayers: {
        select: {
          player: { select: { id: true, name: true, club: true, position: true } },
        },
        orderBy: [{ acquiredAt: 'asc' }, { createdAt: 'asc' }],
      },
    },
  });
  if (!member || !isActivePrismaMembership(member)) return { ok: false, status: 'not-found' };

  const players = member.rosterPlayers.map(({ player }) => player);

  return {
    ok: true,
    roster: {
      memberId: member.id,
      teamName: member.teamName,
      teamLogoUrl: member.teamLogoUrl,
      ...teamLogoFramingFields(member),
      isYours: member.id === access.memberId,
      players,
    },
  };
}
