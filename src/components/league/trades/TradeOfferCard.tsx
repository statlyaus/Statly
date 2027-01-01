'use client';

import { useId } from 'react';

import { TeamMark } from '@/components/scores/MatchupScore';
import { DisclosureChevron } from '@/components/ui/Disclosure';
import { focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type {
  LeagueTradeDto,
  TradeActionName,
  TradeOfferPlayerDto,
  TradeRulesDto,
  TradeTeamDto,
} from '@/server/leagues/trades/tradeContracts';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';

import { TradeOfferActions } from './TradeOfferActions';
import { TradeOfferDetails } from './TradeOfferDetails';
import { TradeOfferStatus } from './TradeOfferStatus';
import { VERDICT_TONE_CLASS } from './TradeVerdictStrip';
import { formatTradeDateTime } from './tradeDateFormatting';
import { buildTradeVerdict, type TradeVerdict } from './tradeVerdict';

interface TradeOfferCardProps {
  leagueId: string;
  trade: LeagueTradeDto;
  teams: TradeTeamDto[];
  playerStats: LeaguePlayerStatDatasetDto;
  rules?: TradeRulesDto;
  isExpanded?: boolean;
  isPending: boolean;
  onExpandedChange?: () => void;
  onAction: (trade: LeagueTradeDto, action: Exclude<TradeActionName, 'counter'>) => void;
  onCounter: (trade: LeagueTradeDto) => void;
}

function getTradeTimestampMeta(trade: LeagueTradeDto): { label: string; value: string } {
  const offer = trade.currentOffer;
  switch (trade.status) {
    case 'PENDING':
      return { label: 'Expires', value: offer.expiresAt };
    case 'ACCEPTED_PENDING_REVIEW':
      // Left alone, the trade completes when its review ends, unless a bite holds it.
      return {
        label: trade.heldReason
          ? 'Review ends'
          : offer.reviewMode === 'veto'
            ? 'Goes through unless vetoed by'
            : 'Goes through unless rejected by',
        value: offer.reviewEndsAt ?? offer.expiresAt,
      };
    case 'COMPLETED':
      return {
        label: 'Completed',
        value: trade.completedAt ?? trade.resolvedAt ?? trade.updatedAt,
      };
    case 'DECLINED':
      return { label: 'Declined', value: trade.resolvedAt ?? trade.updatedAt };
    case 'WITHDRAWN':
      return { label: 'Withdrawn', value: trade.resolvedAt ?? trade.updatedAt };
    case 'COMMISSIONER_REJECTED':
      return { label: 'Rejected', value: trade.resolvedAt ?? trade.updatedAt };
    case 'VETOED':
      return { label: 'Vetoed', value: trade.resolvedAt ?? trade.updatedAt };
    case 'EXPIRED':
      return { label: 'Expired', value: offer.expiresAt };
    case 'FAILED':
      return { label: 'Failed', value: trade.resolvedAt ?? trade.updatedAt };
  }
}

export function TradeOfferCard({
  leagueId,
  trade,
  teams,
  playerStats,
  rules,
  isExpanded = false,
  isPending,
  onExpandedChange,
  onAction,
  onCounter,
}: TradeOfferCardProps): React.JSX.Element {
  const detailsId = useId();
  const offer = trade.currentOffer;
  const viewerTeam = teams.find((team) => team.isViewer);
  const viewerParty = [trade.memberOne, trade.memberTwo].find(
    (party) => party.memberId === viewerTeam?.memberId
  );
  const perspectiveParty =
    viewerParty ??
    [trade.memberOne, trade.memberTwo].find((party) => party.memberId === offer.proposerMemberId) ??
    trade.memberOne;
  const opponentParty =
    perspectiveParty.memberId === trade.memberOne.memberId ? trade.memberTwo : trade.memberOne;
  const perspectiveMemberId = perspectiveParty.memberId;
  const completed = trade.status === 'COMPLETED';
  const sends = completed ? 'sent' : 'sends';
  const sendingHeading = viewerParty
    ? completed
      ? 'You sent'
      : 'You send'
    : `${perspectiveParty.teamName} ${sends}`;
  const receivingHeading = viewerParty
    ? completed
      ? 'You received'
      : 'You receive'
    : `${opponentParty.teamName} ${sends}`;
  const sendingPlayers = offer.players.filter(
    (player) => player.fromMemberId === perspectiveMemberId
  );
  const receivingPlayers = offer.players.filter(
    (player) => player.toMemberId === perspectiveMemberId
  );
  const displayTitle = buildPackageTitle(sendingPlayers, receivingPlayers);
  const youLabel = viewerParty ? 'you' : perspectiveParty.teamName;
  const verdict = fromPerspective(
    buildTradeVerdict(
      sendingPlayers.map((player) => player.id),
      receivingPlayers.map((player) => player.id),
      playerStats
    ),
    youLabel
  );
  // Squads are today's. Once a trade is decided they may already hold its players, so "after trade"
  // would count them twice.
  const undecided = trade.status === 'PENDING' || trade.status === 'ACCEPTED_PENDING_REVIEW';
  const perspectiveSquad =
    (undecided && teams.find((team) => team.memberId === perspectiveMemberId)?.players) || null;
  const timestampMeta = getTradeTimestampMeta(trade);

  return (
    <article className="bg-card text-foreground">
      {/* Only the chevron opens the offer, so the header does not light up as if all of it did. */}
      <header className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-3 px-3 py-3 sm:px-4 lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:items-center">
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-controls={detailsId}
          aria-label={`Offer details: ${displayTitle}`}
          onClick={onExpandedChange}
          className={cn(
            'inline-flex size-11 items-center justify-center self-start rounded-cut text-muted-foreground transition-colors hover:bg-accent hover:text-foreground lg:self-auto',
            focusOutline
          )}
        >
          <DisclosureChevron open={isExpanded} className="size-5" />
        </button>

        <div className="flex min-w-0 items-start gap-3">
          <TeamMark
            teamName={opponentParty.teamName}
            logoUrl={opponentParty.teamLogoUrl}
            logoFraming={
              teams.find((team) => team.memberId === opponentParty.memberId)?.teamLogoFraming
            }
          />
          <div className="min-w-0">
            <p className="break-words text-xs font-semibold text-muted-foreground">
              {`${opponentParty.teamName} · Offer ${offer.sequence}`}
            </p>
            <h3 className="heading-card break-words text-foreground">{displayTitle}</h3>
            <p className="break-words text-xs text-muted-foreground">
              {sendingHeading}{' '}
              <span className="font-semibold text-foreground">
                {formatPackageSummary(sendingPlayers)}
              </span>{' '}
              · {receivingHeading}{' '}
              <span className="font-semibold text-foreground">
                {formatPackageSummary(receivingPlayers)}
              </span>
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
              <span
                className={`border border-current px-2 py-0.5 font-bold ${VERDICT_TONE_CLASS[verdict.tone]}`}
              >
                {verdict.short}
              </span>
              <TradeOfferStatus status={trade.status} />
              <span className="text-muted-foreground">
                {timestampMeta.label}{' '}
                <span className="font-semibold text-foreground">
                  {formatTradeDateTime(timestampMeta.value)}
                </span>
              </span>
            </div>
          </div>
        </div>

        <div className="col-start-2 lg:col-start-auto">
          <TradeOfferActions
            trade={trade}
            title={displayTitle}
            isPending={isPending}
            onAction={onAction}
            onCounter={onCounter}
          />
        </div>
      </header>

      {isExpanded && (
        <TradeOfferDetails
          id={detailsId}
          leagueId={leagueId}
          trade={trade}
          sendingPlayers={sendingPlayers}
          receivingPlayers={receivingPlayers}
          sendingHeading={sendingHeading}
          receivingHeading={receivingHeading}
          perspectiveTeamName={perspectiveParty.teamName}
          opponentTeamName={opponentParty.teamName}
          displayTitle={displayTitle}
          playerStats={playerStats}
          verdict={verdict}
          youLabel={youLabel}
          perspectiveSquad={perspectiveSquad}
          rules={rules}
        />
      )}
    </article>
  );
}

/** Verdict wording is written for "you"; a commissioner reads it for the proposing team. */
function fromPerspective(verdict: TradeVerdict, youLabel: string): TradeVerdict {
  if (youLabel === 'you') return verdict;
  return {
    ...verdict,
    headline: verdict.headline.replace(/^You (win|lose)/, (_, verb) => `${youLabel} ${verb}s`),
  };
}

function buildPackageTitle(
  sendingPlayers: TradeOfferPlayerDto[],
  receivingPlayers: TradeOfferPlayerDto[]
): string {
  return `${formatPackageTitle(sendingPlayers)} ↔ ${formatPackageTitle(receivingPlayers)}`;
}

function formatPackageTitle(players: TradeOfferPlayerDto[]): string {
  if (players.length === 0) return 'No players';
  const visibleNames = players.slice(0, 2).map((player) => lastName(player.name));
  const remaining = players.length - visibleNames.length;
  return `${visibleNames.join(', ')}${remaining > 0 ? ` +${remaining}` : ''}`;
}

function formatPackageSummary(players: TradeOfferPlayerDto[]): string {
  if (players.length === 0) return 'no players';
  if (players.length === 1) return players[0].name;
  return `${players.length} players · ${players
    .slice(0, 2)
    .map((player) => lastName(player.name))
    .join(', ')}${players.length > 2 ? ` +${players.length - 2}` : ''}`;
}

function lastName(name: string): string {
  return name.trim().split(/\s+/).at(-1) ?? name;
}
