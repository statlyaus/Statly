import { TeamBadge } from '~/ui/TeamBadge';
import { Row } from '~/ui/List';

import { otherTeam, sidesLine, tradeSides, tradeState, tradeTitle } from './tradesModel';
import type { Trade, TradesSnapshot } from './tradesTypes';

interface TradeRowProps {
  trade: Trade;
  league: TradesSnapshot;
  timeZone: string;
  onPress: () => void;
}

export function TradeRow({ trade, league, timeZone, onPress }: TradeRowProps) {
  const viewerId = league.viewerMemberId;
  const other = otherTeam(trade, viewerId);
  const team = league.teams.find((entry) => entry.memberId === other.memberId);
  return (
    <Row
      title={tradeTitle(trade, viewerId)}
      subtitle={`${sidesLine(tradeSides(trade, trade.currentOffer, viewerId))}\n${tradeState(trade, viewerId, timeZone)}`}
      leading={
        <TeamBadge
          name={other.teamName}
          logoUrl={other.teamLogoUrl}
          framing={team?.teamLogoFraming}
          size={36}
        />
      }
      opens
      onPress={onPress}
    />
  );
}
