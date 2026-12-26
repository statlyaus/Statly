import { useRouter } from 'expo-router';
import type { ReactElement } from 'react';

import { plural } from '~/lib/words';
import { Row, Section } from '~/ui/List';
import { Screen } from '~/ui/Screen';
import { Text } from '~/ui/Text';
import { space } from '~/theme';

import {
  neededLine,
  POSITION_NAMES,
  rosterGroups,
  type DraftBoard,
  type DraftRoom,
} from './draftModel';
import { PlayerLine } from './PlayerLine';

interface TeamPanelProps {
  room: DraftRoom;
  board: DraftBoard;
  memberId: string;
  onRefresh: () => void;
  refreshing: boolean;
  header: ReactElement;
}

/** Your drafted players by the spots they fill, and what is still open. */
export function TeamPanel({
  room,
  board,
  memberId,
  onRefresh,
  refreshing,
  header,
}: TeamPanelProps) {
  const router = useRouter();
  const over = board.status === 'COMPLETED';
  const mine = board.picks.filter((pick) => pick.member.id === memberId);
  const pickOf = new Map(mine.map((pick) => [pick.player.id, pick]));
  const groups = rosterGroups(
    mine.map((pick) => pick.player),
    room.limits
  );
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      {header}
      <Text variant="strong" style={{ paddingHorizontal: space.lg }}>
        {over ? `You drafted ${plural(mine.length, 'player', 'players')}` : neededLine(groups)}
      </Text>
      {groups
        .filter((group) => group.limit > 0 || group.players.length > 0)
        .map((group) => (
          <Section
            key={group.position}
            title={`${POSITION_NAMES[group.position]}, ${group.players.length} of ${group.limit}`}
          >
            {group.players.length ? (
              group.players.map((player) => {
                const pick = pickOf.get(player.id);
                return (
                  <PlayerLine
                    key={player.id}
                    player={player}
                    detail={
                      pick ? `Pick ${pick.overall}${pick.auto ? ', auto-pick' : ''}` : undefined
                    }
                  />
                );
              })
            ) : (
              <Row title="Nobody yet" disabled />
            )}
          </Section>
        ))}
      {over ? (
        <Section>
          <Row title="Open your team" opens onPress={() => router.push('/team')} />
        </Section>
      ) : null}
    </Screen>
  );
}
