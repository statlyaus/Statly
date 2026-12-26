import type { NextResponse } from 'next/server';
import { describe, expectTypeOf, it } from 'vitest';

import type {
  GET as getLineup,
  PATCH as saveLineup,
} from '@/app/api/leagues/[id]/lineups/[round]/route';
import type { GET as getWaivers } from '@/app/api/leagues/[id]/waivers/route';
import type { ManagerHome } from '@/server/dashboard/managerHome';
import type { PublicLeagueInvitePreview } from '@/server/leagues/invitePreview';
import type { LeagueMatchupReadModel } from '@/server/leagues/matchupReadModel';
import type { LeagueStandingsHistory } from '@/server/leagues/standingsHistoryLoader';
import type { LeagueTeamRoster } from '@/server/leagues/teamRosterReadModel';
import type { loadPlayerMatches } from '@/server/players/playerMatchesReadModel';
import type { LeaguePlayerDetail, LeaguePlayersPage } from '@/server/players/leaguePlayers';
import type { GlobalNotificationList } from '@/app/api/notifications/route';
import type { LeagueTradeCentreSnapshot } from '@/server/leagues/trades/tradeContracts';

import type { ManagerHome as AppManagerHome } from '../../mobile/src/api/types';
import type { StandingsAnswer, TeamRosterAnswer } from '../../mobile/src/ladder/ladderTypes';
import type { InvitePreview } from '../../mobile/src/league/leagueTypes';
import type { MatchupAnswer } from '../../mobile/src/matchup/matchupTypes';
import type { NotificationList } from '../../mobile/src/notifications/notificationsTypes';
import type {
  LeaguePlayerDetail as AppLeaguePlayerDetail,
  LeaguePlayersPage as AppLeaguePlayersPage,
  PlayerMatch,
} from '../../mobile/src/players/playersTypes';
import type { LineupAnswer, SavedLineupAnswer } from '../../mobile/src/team/teamTypes';
import type { TradesSnapshot } from '../../mobile/src/trades/tradesTypes';
import type { WaiversSnapshot } from '../../mobile/src/waivers/waiversTypes';

/** What a value becomes once it has been sent as JSON. */
type Sent<T> = T extends Date ? string : T extends object ? { [Key in keyof T]: Sent<T[Key]> } : T;

/** Every body a route can answer with, read from the type its handler infers. */
type Body<Handler extends (...args: never[]) => unknown> =
  Awaited<ReturnType<Handler>> extends infer Answer
    ? Answer extends NextResponse<infer Json>
      ? Sent<Json>
      : never
    : never;

/** The `data` of a route's successful answer. */
type Data<Handler extends (...args: never[]) => unknown> =
  Body<Handler> extends infer Json ? (Json extends { data: infer Value } ? Value : never) : never;

/**
 * The phone app describes the answers it reads in its own types, because it cannot import server code.
 * These fail `npm run typecheck:tests` when a route's answer stops carrying what the app reads. An old
 * version of the app stays on phones for months, so a failure here means "keep the field", not "edit the
 * app's copy".
 */
describe('answers the phone app reads', () => {
  it('home', () => {
    expectTypeOf<ManagerHome>().toExtend<AppManagerHome>();
  });

  it('invite', () => {
    expectTypeOf<PublicLeagueInvitePreview>().toExtend<InvitePreview>();
  });

  it('line-up', () => {
    expectTypeOf<Data<typeof getLineup>>().not.toBeNever();
    expectTypeOf<Data<typeof getLineup>>().toExtend<LineupAnswer>();
    expectTypeOf<Data<typeof saveLineup>>().not.toBeNever();
    expectTypeOf<Data<typeof saveLineup>>().toExtend<SavedLineupAnswer | null>();
  });

  it('matchup and ladder', () => {
    expectTypeOf<LeagueMatchupReadModel>().toExtend<MatchupAnswer>();
    // The route adds the coach's own member id.
    expectTypeOf<LeagueStandingsHistory>().toExtend<Omit<StandingsAnswer, 'viewerMemberId'>>();
    expectTypeOf<LeagueTeamRoster>().toExtend<TeamRosterAnswer>();
  });

  it('players, waivers and trades', () => {
    expectTypeOf<LeaguePlayersPage>().toExtend<AppLeaguePlayersPage>();
    expectTypeOf<LeaguePlayerDetail>().toExtend<AppLeaguePlayerDetail>();
    expectTypeOf<Awaited<ReturnType<typeof loadPlayerMatches>>>().toExtend<PlayerMatch[]>();
    expectTypeOf<Extract<Body<typeof getWaivers>, { claims: unknown }>>().not.toBeNever();
    expectTypeOf<
      Extract<Body<typeof getWaivers>, { claims: unknown }>
    >().toExtend<WaiversSnapshot>();
    expectTypeOf<LeagueTradeCentreSnapshot>().toExtend<TradesSnapshot>();
  });

  it('notifications', () => {
    expectTypeOf<GlobalNotificationList>().toExtend<NotificationList>();
  });
});
