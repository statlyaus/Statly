import { z } from 'zod';

import type { TradeReviewMode } from '@/lib/trades/tradeAcceptancePath';
import { TRADE_VIEWS, type TradeView } from '@/lib/trades/tradeViews';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';
import type { TeamSymbolFraming } from '@/lib/teamSymbol';

export { TRADE_VIEWS, type TradeView };

export type TradeReviewModeDto = TradeReviewMode;
export type TradeThreadStatusDto =
  | 'PENDING'
  | 'ACCEPTED_PENDING_REVIEW'
  | 'COMPLETED'
  | 'DECLINED'
  | 'WITHDRAWN'
  | 'COMMISSIONER_REJECTED'
  | 'VETOED'
  | 'EXPIRED'
  | 'FAILED';
export type TradeOfferStatusDto = TradeThreadStatusDto | 'COUNTERED';

export interface TradeRulesDto {
  limit: number;
  reviewMode: TradeReviewModeDto;
  deadline: string | null;
  offerExpiryHours: number;
  reviewHours: number;
  vetoThreshold: number;
}

export interface TradePlayerDto {
  id: string;
  name: string;
  club: string;
  position: string;
}

export interface TradeTeamDto {
  memberId: string;
  teamName: string;
  teamLogoUrl: string | null;
  /** Only when the owner moved or zoomed the symbol in team settings. */
  teamLogoFraming?: TeamSymbolFraming;
  isViewer: boolean;
  /** The league owner or a co-commissioner: an offer with this team goes to a veto vote. */
  isCommissioner: boolean;
  players: TradePlayerDto[];
}

export interface TradeOfferPlayerDto extends TradePlayerDto {
  fromMemberId: string;
  toMemberId: string;
}

export interface TradeOfferDto {
  id: string;
  sequence: number;
  proposerMemberId: string;
  recipientMemberId: string;
  status: TradeOfferStatusDto;
  message: string | null;
  expiresAt: string;
  reviewMode: TradeReviewModeDto;
  /** The league's review hours when this offer was made, which are the ones it follows. */
  reviewHours: number;
  reviewEndsAt: string | null;
  vetoThreshold: number;
  vetoCount: number;
  players: TradeOfferPlayerDto[];
  createdAt: string;
  updatedAt: string;
}

export interface TradeEventDto {
  id: string;
  type: string;
  actorMemberId: string | null;
  previousStatus: string | null;
  nextStatus: string;
  reasonCode: string | null;
  reason: string | null;
  createdAt: string;
}

export interface LeagueTradeDto {
  id: string;
  status: TradeThreadStatusDto;
  version: number;
  memberOne: Pick<TradeTeamDto, 'memberId' | 'teamName' | 'teamLogoUrl'>;
  memberTwo: Pick<TradeTeamDto, 'memberId' | 'teamName' | 'teamLogoUrl'>;
  currentOffer: TradeOfferDto;
  offerHistory: TradeOfferDto[];
  events: TradeEventDto[];
  completedAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  allowedActions: TradeActionName[];
  /** Set while a Bloodsucker bite waits on either team: the trade cannot complete until it is done. */
  heldReason: 'BITE_PENDING' | 'BLOODSUCKER_RESULT_PENDING' | null;
}

export interface LeagueTradeCentreSnapshot {
  leagueId: string;
  viewerMemberId: string;
  isCommissioner: boolean;
  rules: TradeRulesDto;
  /** The most players a squad can hold, lineup and bench together. */
  rosterCapacity: number;
  /** No trade can be offered, accepted, countered or approved once the league's deadline is past. */
  deadlinePassed: boolean;
  playerStats: LeaguePlayerStatDatasetDto;
  teams: TradeTeamDto[];
  trades: LeagueTradeDto[];
  counts: Record<TradeView, number>;
  activeView: TradeView;
  /** Set when one trade was asked for by id. `trades` is empty when the viewer cannot see it. */
  focusedTradeId?: string;
  nextCursor: string | null;
  /**
   * Changes whenever a trade the viewer can see changes. Read before the rest of the snapshot, so a
   * change that lands mid-read makes this value stale (one extra refresh) rather than hiding it.
   */
  revision: string;
  /** Present while the league's trades are closed: why, and when they open again. */
  closedReason?: string;
}

/** Polled by the Trade Centre when no live realtime room is delivering `trade:update` events. */
export interface LeagueTradeRevision {
  revision: string;
}

export interface LeagueTradeDigest {
  actionRequired: number;
  pending: number;
  recent: Array<{
    id: string;
    status: TradeThreadStatusDto;
    teamNames: [string, string];
    playerNames: string[];
    updatedAt: string;
  }>;
}

const idSchema = z.string().trim().min(1).max(128);
const playerIdsSchema = z
  .array(idSchema)
  .min(1)
  .max(30)
  .superRefine((ids, context) => {
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: 'custom', message: 'Players must not be duplicated.' });
    }
  });
const idempotencyKeySchema = z.string().trim().min(8).max(128);

export const createTradeSchema = z
  .object({
    recipientMemberId: idSchema,
    sendingPlayerIds: playerIdsSchema,
    receivingPlayerIds: playerIdsSchema,
    message: z.string().trim().max(1000).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

const versionedCommandSchema = z.object({
  expectedVersion: z.number().int().nonnegative(),
  idempotencyKey: idempotencyKeySchema,
});

export const tradeActionSchema = z.discriminatedUnion('action', [
  versionedCommandSchema.extend({ action: z.literal('accept') }).strict(),
  versionedCommandSchema.extend({ action: z.literal('decline') }).strict(),
  versionedCommandSchema.extend({ action: z.literal('withdraw') }).strict(),
  versionedCommandSchema.extend({ action: z.literal('approve') }).strict(),
  versionedCommandSchema
    .extend({ action: z.literal('reject'), reason: z.string().trim().min(1).max(500) })
    .strict(),
  versionedCommandSchema.extend({ action: z.literal('veto') }).strict(),
  versionedCommandSchema
    .extend({
      action: z.literal('counter'),
      sendingPlayerIds: playerIdsSchema,
      receivingPlayerIds: playerIdsSchema,
      message: z.string().trim().max(1000).optional(),
    })
    .strict(),
]);

export type CreateTradeInput = z.infer<typeof createTradeSchema>;
export type TradeActionInput = z.infer<typeof tradeActionSchema>;
export type TradeActionName = TradeActionInput['action'];

export type TradeServiceErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'INVALID_INPUT'
  | 'INVALID_STATE'
  | 'STALE_VERSION'
  | 'IDEMPOTENCY_CONFLICT'
  | 'TRADE_DEADLINE_PASSED'
  | 'TRADE_LIMIT_REACHED'
  | 'ROSTER_CHANGED'
  | 'ROSTER_LIMIT_EXCEEDED'
  | 'DRAFT_NOT_COMPLETE'
  | 'SEASON_COMPLETE'
  | 'BLOODSUCKER_WINDOW_OPEN'
  | 'BLOODSUCKER_AUTO_FILL_PENDING'
  | 'BITE_PENDING'
  | 'BLOODSUCKER_RESULT_PENDING'
  | 'BLOODSUCKER_CANNOT_TRADE'
  | 'BITTEN_PLAYER_TRADE_BACK'
  | 'PLAYER_LOCKED'
  | 'TIMING_UNAVAILABLE'
  | 'LEAGUE_BUSY';

export class TradeServiceError extends Error {
  constructor(
    public readonly code: TradeServiceErrorCode,
    message: string,
    public readonly status: 400 | 401 | 403 | 404 | 409 | 503 = 400
  ) {
    super(message);
    this.name = 'TradeServiceError';
  }
}
