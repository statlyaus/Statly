import { StyleSheet, View } from 'react-native';

import { colors, maxDenseFontScale, space } from '~/theme';
import { Button } from '~/ui/Button';
import { Text } from '~/ui/Text';

import {
  clockPhase,
  clockText,
  nextPickFor,
  overnightLine,
  spokenClock,
  teamForPick,
  waitLine,
  type DraftBoard,
  type DraftRoom,
  type DraftTeam,
} from './draftModel';
import { useSecondsLeft, useTimed } from './useDraft';

interface DraftHeaderProps {
  room: DraftRoom;
  board: DraftBoard;
  team: DraftTeam | null;
  /** The board may be behind the server, so no countdown is shown. */
  stale: boolean;
  manages: boolean;
  onResume: () => void;
  onOverduePick: () => void;
  busy: boolean;
}

/** Whose pick it is, the clock, and how long until yours. */
export function DraftHeader({
  room,
  board,
  team,
  stale,
  manages,
  onResume,
  onOverduePick,
  busy,
}: DraftHeaderProps) {
  const left = useSecondsLeft(board);
  const phase = clockPhase(board.clock, left);
  const overnight = useTimed(() => overnightLine(room, Date.now() - board.clockOffset) ?? '');
  const seconds = Math.max(left, 0);
  const onClock = teamForPick(room, board.currentPick);
  const yourTurn = onClock !== null && onClock.memberId === team?.memberId;
  const lastPick = team
    ? board.picks.filter((pick) => pick.member.id === team.memberId).at(-1)
    : undefined;
  const paused = board.status === 'PAUSED';
  const round = Math.ceil(board.currentPick / Math.max(room.teams.length, 1));

  const title = paused ? 'Draft paused' : yourTurn ? 'Your pick' : (onClock?.name ?? 'Draft live');
  const lines = [
    `Pick ${board.currentPick} of ${room.totalPicks}, round ${round}${yourTurn || paused ? '' : '. On the clock now'}`,
    paused
      ? manages
        ? 'The clock is held until you resume the draft'
        : 'The clock is held until your commissioner resumes the draft'
      : stale
        ? null
        : phase === 'finalising'
          ? 'Time is up. Statly is making the pick'
          : phase === 'overdue'
            ? overdueLine(yourTurn, manages)
            : phase === 'running'
              ? overnight || null
              : null,
    !team
      ? 'You do not pick in this draft'
      : yourTurn
        ? null
        : waitLine(board.currentPick, nextPickFor(room, team, board)),
    lastPick
      ? `Your last pick: ${lastPick.player.name}, ${lastPick.player.position}${lastPick.auto ? '. Statly made it when your clock ran out' : ''}`
      : null,
  ].filter((line) => line !== null);

  return (
    <View style={[styles.box, yourTurn && !paused && styles.yours]}>
      <View style={styles.row}>
        <View style={styles.words} accessible accessibilityLabel={[title, ...lines].join('. ')}>
          <Text variant="heading">{title}</Text>
          {lines.map((line) => (
            <Text key={line} variant="caption">
              {line}
            </Text>
          ))}
        </View>
        <Text
          variant="score"
          maxFontSizeMultiplier={maxDenseFontScale}
          accessibilityRole="timer"
          accessibilityLabel={stale ? 'The clock is catching up' : `${spokenClock(seconds)} left`}
          testID="draft-clock"
        >
          {stale ? '–:––' : clockText(seconds)}
        </Text>
      </View>
      {paused && manages ? (
        <Button title="Resume the draft" onPress={onResume} busy={busy} />
      ) : phase === 'overdue' && manages && !yourTurn && !stale ? (
        <Button title="Make the pick now" onPress={onOverduePick} busy={busy} />
      ) : null}
    </View>
  );
}

function overdueLine(yourTurn: boolean, manages: boolean): string {
  if (yourTurn) {
    return 'Your time ran out. Drafting now gives you your auto-pick: your queue first, then the best-rated player who fits';
  }
  return manages ? 'This pick is late' : 'This pick is late. Your commissioner can make it';
}

const styles = StyleSheet.create({
  box: { backgroundColor: colors.white, padding: space.lg, gap: space.md },
  yours: { backgroundColor: colors.sun },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  words: { flex: 1, gap: 2 },
});
