import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';

import { ClubLead, spokenPlayer } from '~/players/PlayerFacts';
import { rowColumns, spokenStats } from '~/players/playersModel';
import { Row, Section } from '~/ui/List';

import type { TradeSide } from './tradesModel';
import { statsLine } from './tradesModel';

interface TradeSidesProps {
  sides: readonly TradeSide[];
  stats: LeaguePlayerStatDatasetDto;
  onOpenPlayer?: (playerId: string) => void;
}

/** What each side of a trade hands over. */
export function TradeSides({ sides, stats, onOpenPlayer }: TradeSidesProps) {
  const columns = rowColumns(stats.columns, 'value');
  return sides.map(({ heading, players }) => (
    <Section key={heading} title={heading}>
      {players.map((player) => {
        const line = stats.playersById[player.id];
        return (
          <Row
            key={player.id}
            title={player.name}
            subtitle={statsLine(player, line, columns)}
            leading={<ClubLead club={player.club} />}
            accessibilityLabel={`${spokenPlayer(player)}. ${
              line?.gamesPlayed ? spokenStats(columns, line.values) : 'No matches recorded'
            }`}
            opens={onOpenPlayer !== undefined}
            onPress={onOpenPlayer ? () => onOpenPlayer(player.id) : undefined}
          />
        );
      })}
    </Section>
  ));
}
