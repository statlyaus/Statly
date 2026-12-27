import type { TeamSymbolFraming } from '@/lib/teamSymbol';
import type { TradeReviewMode } from '@/lib/trades/tradeAcceptancePath';
import type { TradeView } from '@/lib/trades/tradeViews';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';

export type TradeStatus =
  | 'PENDING'
  | 'ACCEPTED_PENDING_REVIEW'
  | 'COMPLETED'
  | 'DECLINED'
  | 'WITHDRAWN'
  | 'COMMISSIONER_REJECTED'
  | 'VETOED'
  | 'EXPIRED'
  | 'FAILED';

export type TradeAction =
  'accept' | 'decline' | 'withdraw' | 'approve' | 'reject' | 'veto' | 'counter';

export interface TradePlayer {
  id: string;
  name: string;
  club: string;
  position: string;
}

export interface TradeTeam {
  memberId: string;
  teamName: string;
  teamLogoUrl: string | null;
  teamLogoFraming?: TeamSymbolFraming;
  isViewer: boolean;
  /** An offer with this team goes to a veto vote instead of commissioner review. */
  isCommissioner: boolean;
  players: TradePlayer[];
}

export interface TradeRules {
  reviewMode: TradeReviewMode;
  deadline: string | null;
  offerExpiryHours: number;
  reviewHours: number;
  vetoThreshold: number;
}

export interface TradeOffer {
  id: string;
  sequence: number;
  proposerMemberId: string;
  recipientMemberId: string;
  status: TradeStatus | 'COUNTERED';
  message: string | null;
  expiresAt: string;
  reviewMode: TradeReviewMode;
  reviewEndsAt: string | null;
  vetoThreshold: number;
  vetoCount: number;
  players: (TradePlayer & { fromMemberId: string; toMemberId: string })[];
  createdAt: string;
}

export interface TradeEvent {
  id: string;
  type: string;
  actorMemberId: string | null;
  nextStatus: string;
  reason: string | null;
  createdAt: string;
}

export interface Trade {
  id: string;
  status: TradeStatus;
  /** Sent back with every answer, so an answer to an older offer is refused. */
  version: number;
  memberOne: Pick<TradeTeam, 'memberId' | 'teamName' | 'teamLogoUrl'>;
  memberTwo: Pick<TradeTeam, 'memberId' | 'teamName' | 'teamLogoUrl'>;
  currentOffer: TradeOffer;
  offerHistory: TradeOffer[];
  events: TradeEvent[];
  resolvedAt: string | null;
  updatedAt: string;
  /** What the server will let you do now. */
  allowedActions: TradeAction[];
  heldReason: 'BITE_PENDING' | 'BLOODSUCKER_RESULT_PENDING' | null;
}

/** GET /api/leagues/[id]/trades?view= */
export interface TradesSnapshot {
  viewerMemberId: string;
  isCommissioner: boolean;
  rules: TradeRules;
  playerStats: LeaguePlayerStatDatasetDto;
  teams: TradeTeam[];
  trades: Trade[];
  counts: Record<TradeView, number>;
  activeView: TradeView;
  nextCursor: string | null;
  /** Present while trades are closed: why, and when they open again. */
  closedReason?: string;
}

/** POST /api/leagues/[id]/trades and POST /api/leagues/[id]/trades/[tradeId]/actions */
export interface TradeAnswer {
  threadId: string;
  offerId: string;
  /** What the server did, which is not always what was asked: an offer can expire first. */
  status: string;
  version: number;
}
