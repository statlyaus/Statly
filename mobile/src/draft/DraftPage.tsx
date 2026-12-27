import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useKeepAwake } from 'expo-keep-awake';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';

import { createAutoPickRosterFit } from '@/lib/draft/autoPickRosterFit';

import { useAuth } from '~/auth/AuthProvider';
import { homeQueryKey } from '~/league/LeagueProvider';
import { colors, maxContentWidth, space } from '~/theme';
import { confirmHaptic } from '~/ui/Button';
import { confirm } from '~/ui/confirm';
import { HeaderButton } from '~/ui/HeaderButton';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { Segments } from '~/ui/Segments';
import { Empty, errorMessage, Loading, QueryView } from '~/ui/States';

import { BoardPanel } from './BoardPanel';
import { draftKeys, makeOverduePick, runDraft } from './draftApi';
import { DraftHeader } from './DraftHeader';
import {
  myTeam,
  openPicks,
  pickFailure,
  teamForPick,
  type DraftBoard,
  type DraftRoom,
} from './draftModel';
import type { DraftedPlayer } from './draftTypes';
import { LobbyPanel } from './LobbyPanel';
import { PlayersPanel } from './PlayersPanel';
import { QueuePanel } from './QueuePanel';
import { TeamPanel } from './TeamPanel';
import { useDraft, useDraftPlayers, useDraftQueue, useMakePick, useTurnAlerts } from './useDraft';

export default function DraftPage() {
  const { draftId } = useLocalSearchParams<{ draftId: string }>();
  return <Draft key={draftId} draftId={draftId} />;
}

function Draft({ draftId }: { draftId: string }) {
  const router = useRouter();
  const draft = useDraft(draftId);
  const { room, board } = draft;

  if (draft.removed) {
    return (
      <Screen>
        <Empty
          title="You are no longer in this league"
          message="Its draft goes on without your team. Ask your commissioner if that is a mistake."
          action={{ title: 'Go to home', onPress: () => router.dismissTo('/home') }}
        />
      </Screen>
    );
  }
  if (room.data && board.data) {
    return <Room draft={draft} room={room.data} board={board.data} />;
  }
  return (
    <Screen>
      {room.isError ? (
        <QueryView query={room}>{() => null}</QueryView>
      ) : (
        <QueryView query={board}>{() => <Loading />}</QueryView>
      )}
    </Screen>
  );
}

type Control = 'start' | 'pause' | 'resume' | 'overdue';

const VIEWS = {
  lobby: 'Lobby',
  players: 'Players',
  queue: 'Queue',
  board: 'Board',
  team: 'My team',
  results: 'Results',
} as const;
type RoomView = keyof typeof VIEWS;

function viewsFor(board: DraftBoard, drafting: boolean): RoomView[] {
  if (board.status === 'SCHEDULED')
    return drafting ? ['lobby', 'players', 'queue'] : ['lobby', 'players'];
  if (board.status === 'COMPLETED') return drafting ? ['team', 'results'] : ['results'];
  return drafting ? ['players', 'queue', 'board', 'team'] : ['board', 'players'];
}

function Room({
  draft,
  room,
  board,
}: {
  draft: ReturnType<typeof useDraft>;
  room: DraftRoom;
  board: DraftBoard;
}) {
  const client = useQueryClient();
  const { user } = useAuth();
  const { height, fontScale } = useWindowDimensions();
  const [chosen, setChosen] = useState<RoomView | null>(null);
  const [search, setSearch] = useState('');

  const userId = user?.uid ?? '';
  const team = myTeam(room, userId);
  const manages = room.managerUserIds.includes(userId);
  const live = board.status === 'LIVE';
  const over = board.status === 'COMPLETED';
  const yourTurn =
    live && team !== null && teamForPick(room, board.currentPick)?.memberId === team.memberId;

  const views = viewsFor(board, team !== null);
  const view = chosen && views.includes(chosen) ? chosen : views[0]!;

  const taken = new Set(board.picks.map((pick) => pick.player.id));
  // The same check the server makes of every pick, so a player it would refuse is not offered.
  const fits = createAutoPickRosterFit(
    room.limits,
    board.picks
      .filter((entry) => entry.member.id === team?.memberId)
      .map((entry) => entry.player.position)
  );
  const hasSpot = (player: DraftedPlayer) => fits(player.position);
  const pool = useDraftPlayers(room.id, !over);
  const queue = useDraftQueue(room.id, team !== null && !over);
  const waiting = queue.query.data?.filter((item) => !taken.has(item.playerId));

  const pick = useMakePick(room.id);
  const draftingId = pick.isPending ? pick.variables.player.id : null;
  // Once the pick shows as saved, an unanswered request no longer needs explaining.
  const pickError = pick.isError && !taken.has(pick.variables.player.id) ? pick : null;
  const takenByOther =
    pick.isError &&
    taken.has(pick.variables.player.id) &&
    board.picks.some(
      (entry) => entry.player.id === pick.variables.player.id && entry.member.id !== team?.memberId
    );

  const refresh = () =>
    Promise.all(
      [draftKeys.room, draftKeys.board, draftKeys.queue].map((key) =>
        client.invalidateQueries({ queryKey: key(room.id) })
      )
    );
  const control = useMutation({
    mutationFn: ({ action, revision }: { action: Control; revision: number }) =>
      action === 'overdue' ? makeOverduePick(room.id, revision) : runDraft(room.id, action),
    onSuccess: confirmHaptic,
    onSettled: async () => {
      void client.invalidateQueries({ queryKey: homeQueryKey(user?.uid) });
      await refresh();
    },
  });

  const run = (action: Control) => control.mutate({ action, revision: board.clock.revision });
  // An unanswered change can still have been saved, which moves the clock on to a new revision.
  const controlError =
    control.isError && control.variables.revision === board.clock.revision ? control.error : null;

  const draftPlayer = async (player: DraftedPlayer) => {
    const overall = board.currentPick;
    const sure = await confirm({
      title: `Draft ${player.name}?`,
      message: `${player.position}, ${player.club}. ${
        openPicks(room, board).length === 1
          ? 'This is the last pick, and it cannot be undone.'
          : `Only a commissioner can undo pick ${overall}.`
      }`,
      action: 'Draft',
    });
    if (sure) pick.mutate({ player, overall });
  };
  const start = async () => {
    const sure = await confirm({
      title: 'Start the draft now?',
      message: 'The first clock starts straight away, and the order and team sizes are locked.',
      action: 'Start draft',
    });
    if (sure) run('start');
  };
  const pause = async () => {
    const sure = await confirm({
      title: 'Pause the draft?',
      message: 'The clock is held for every team until you resume.',
      action: 'Pause draft',
    });
    if (sure) run('pause');
  };

  // On a short window or with large text the clock would leave no room for the list under it.
  const pinned = height / fontScale > 500;
  const top = (
    <View style={styles.top}>
      {live || board.status === 'PAUSED' ? (
        <DraftHeader
          room={room}
          board={board}
          team={team}
          stale={draft.stale}
          manages={manages}
          onResume={() => run('resume')}
          onOverduePick={() => run('overdue')}
          busy={control.isPending}
        />
      ) : null}
      {draft.stale ? (
        <Notice
          tone="outage"
          message={
            live && team
              ? 'Connection lost. The draft goes on. If your clock runs out, Statly drafts for you: your queue first, then the best-rated player who fits.'
              : 'Connection lost. This board may be out of date.'
          }
        />
      ) : draft.connection === 'failed' && !over ? (
        <Notice
          tone="outage"
          message="Live updates are down. Statly checks the board every 5 seconds instead, and you can still draft."
        />
      ) : null}
      {pickError ? (
        <Notice
          tone="error"
          message={pickFailure(pickError.variables.player.name, pickError.error)}
        />
      ) : takenByOther ? (
        <Notice
          tone="error"
          message={`${pick.variables!.player.name} went to another team before your pick was saved. Draft someone else.`}
        />
      ) : null}
      {controlError ? <Notice tone="error" message={errorMessage(controlError)} /> : null}
      {queue.error ? (
        <Notice tone="error" message={`Queue not saved. ${errorMessage(queue.error)}`} />
      ) : null}
      {views.length > 1 ? (
        <Segments
          labels={views.map((entry) => VIEWS[entry])}
          selected={views.indexOf(view)}
          onSelect={(index) => setChosen(views[index]!)}
        />
      ) : null}
    </View>
  );
  const header = pinned ? <></> : top;
  const onDraft =
    yourTurn && !draft.stale ? (player: DraftedPlayer) => void draftPlayer(player) : null;

  return (
    <View style={styles.page}>
      <Stack.Screen
        options={{
          title: over ? 'Draft results' : 'Draft',
          headerRight:
            live && manages
              ? () => (
                  <HeaderButton icon="pause" label="Pause the draft" onPress={() => void pause()} />
                )
              : undefined,
          headerSearchBarOptions:
            view === 'players'
              ? {
                  placeholder: 'Search players',
                  hideWhenScrolling: false,
                  autoCapitalize: 'none',
                  onChangeText: ({ nativeEvent }) => setSearch(nativeEvent.text),
                }
              : undefined,
        }}
      />
      <TurnAlerts board={board} yourTurn={yourTurn} />
      {live ? <KeepAwake /> : null}
      {pinned ? top : null}
      {view === 'players' ? (
        <PlayersPanel
          pool={pool}
          taken={taken}
          search={search}
          queue={waiting}
          onQueue={queue.add}
          onUnqueue={queue.remove}
          onDraft={onDraft}
          hasSpot={hasSpot}
          draftingId={draftingId}
          header={header}
        />
      ) : view === 'queue' ? (
        <QueuePanel
          query={queue.query}
          queue={waiting}
          onReplace={queue.replace}
          onDraft={onDraft}
          hasSpot={hasSpot}
          draftingId={draftingId}
          onFindPlayers={() => setChosen('players')}
          header={header}
        />
      ) : view === 'lobby' ? (
        <LobbyPanel
          room={room}
          memberId={team?.memberId ?? null}
          manages={manages}
          onStart={() => void start()}
          starting={control.isPending}
          onRefresh={refresh}
          header={header}
        />
      ) : view === 'team' && team ? (
        <TeamPanel
          room={room}
          board={board}
          memberId={team.memberId}
          onRefresh={refresh}
          header={header}
        />
      ) : (
        <BoardPanel
          room={room}
          board={board}
          memberId={team?.memberId ?? null}
          onRefresh={refresh}
          header={header}
        />
      )}
    </View>
  );
}

/** Its own component, so the ticking clock does not redraw the lists. */
function TurnAlerts({ board, yourTurn }: { board: DraftBoard; yourTurn: boolean }) {
  useTurnAlerts(board, yourTurn);
  return null;
}

/** A pick clock can outlast the phone's own lock timer, so the screen stays on while a draft is live. */
function KeepAwake() {
  useKeepAwake(undefined, { suppressDeactivateWarnings: true });
  return null;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.page },
  top: {
    width: '100%',
    maxWidth: maxContentWidth,
    alignSelf: 'center',
    gap: space.md,
    paddingBottom: space.sm,
  },
});
