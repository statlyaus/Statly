import type { ReactElement } from 'react';
import { SectionList, StyleSheet, View } from 'react-native';

import { colors, maxContentWidth, space } from '~/theme';
import { Badge } from '~/ui/Badge';
import { Row, Section } from '~/ui/List';
import { Empty } from '~/ui/States';
import { Text } from '~/ui/Text';
import { usePullToRefresh } from '~/ui/usePullToRefresh';

import { picksByRound, teamForPick, type DraftBoard, type DraftRoom } from './draftModel';
import { PlayerLine } from './PlayerLine';

interface BoardPanelProps {
  room: DraftRoom;
  board: DraftBoard;
  /** Null when you have no pick in this draft. */
  memberId: string | null;
  onRefresh: () => Promise<unknown>;
  header: ReactElement;
}

const COMING_UP = 6;

/** Every pick by round: newest first while the draft runs, in order once it is over. */
export function BoardPanel({ room, board, memberId, onRefresh, header }: BoardPanelProps) {
  const pull = usePullToRefresh(onRefresh);
  const over = board.status === 'COMPLETED';
  const teamNames = new Map(room.teams.map((team) => [team.memberId, team.name]));
  const comingUp = over
    ? []
    : Array.from({ length: COMING_UP }, (_, index) => board.currentPick + index).flatMap(
        (overall) => {
          const team = teamForPick(room, overall);
          return team ? [{ overall, team }] : [];
        }
      );

  return (
    <SectionList
      sections={picksByRound(board.picks, !over)}
      keyExtractor={(pick) => pick.id}
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={styles.list}
      {...pull}
      stickySectionHeadersEnabled={false}
      ListHeaderComponent={
        <View>
          {header}
          {comingUp.length ? (
            <View style={styles.next}>
              <Section title="Coming up">
                {comingUp.map(({ overall, team }, index) => (
                  <Row
                    key={overall}
                    title={team.name}
                    subtitle={index === 0 ? `Pick ${overall}, on the clock` : `Pick ${overall}`}
                    trailing={
                      team.memberId === memberId ? <Badge label="You" tone="solid" /> : null
                    }
                  />
                ))}
              </Section>
            </View>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <Empty title="No picks yet" message="Each pick shows here as soon as it is saved." />
      }
      renderSectionHeader={({ section }) => (
        <Text variant="heading" style={styles.round}>
          {section.title}
        </Text>
      )}
      renderItem={({ item: pick }) => {
        const yours = pick.member.id === memberId;
        const team = teamNames.get(pick.member.id) ?? pick.member.displayName;
        return (
          <PlayerLine
            player={pick.player}
            number={pick.overall}
            detail={team}
            spoken={`pick ${pick.overall}, ${yours ? 'your team' : team}${pick.auto ? ', auto-pick' : ''}`}
          >
            {pick.auto || yours ? (
              <View style={styles.badges}>
                {pick.auto ? <Badge label="Auto" /> : null}
                {yours ? <Badge label="You" tone="solid" /> : null}
              </View>
            ) : null}
          </PlayerLine>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { flexGrow: 1, width: '100%', maxWidth: maxContentWidth, alignSelf: 'center' },
  badges: { flexDirection: 'row', gap: space.xs, marginRight: space.sm },
  next: { paddingTop: space.lg },
  round: {
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
    paddingBottom: space.sm,
    backgroundColor: colors.page,
  },
});
