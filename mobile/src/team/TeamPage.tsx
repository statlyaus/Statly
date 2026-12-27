import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatLeagueTime } from '@/lib/leagueTime';

import { ApiError } from '~/api/client';
import type { HomeLeague } from '~/api/types';
import { LeagueGate } from '~/league/LeagueGate';
import { ordinal, plural } from '~/lib/words';
import { RoundSwitcher } from '~/matchup/RoundSwitcher';
import { colors, maxContentWidth, space } from '~/theme';
import { Button } from '~/ui/Button';
import { confirm } from '~/ui/confirm';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { Empty, QueryView } from '~/ui/States';
import { TeamBadge } from '~/ui/TeamBadge';
import { Text } from '~/ui/Text';

import { PickSheet, type Pick } from './PickSheet';
import { PlayerLine } from './PlayerLine';
import { useLineup, useSaveLineup } from './teamApi';
import {
  countLineupChanges,
  defaultLine,
  fillEmptySpots,
  findAssignment,
  gameLine,
  groupSpots,
  isEditable,
  lockLine,
  playerLockedAt,
  playersById,
  roundStateWord,
  saveRefusal,
  settleDraft,
  slotCode,
  slotName,
  spotsOf,
  unfillableSlots,
  type Assignment,
  type Spot,
} from './teamModel';
import type { LineupAnswer, SquadPlayer } from './teamTypes';

/** Unsaved lineups by league and round, so changing league and coming back loses nothing. */
type Drafts = Record<string, Draft>;

interface Draft {
  players: Assignment[];
  /** The saved lineup these changes were made on. Another device may have saved since. */
  base: readonly Assignment[];
}

export default function TeamPage() {
  const [drafts, setDrafts] = useState<Drafts>({});
  return (
    <LeagueGate>
      {(league) => (
        <LeagueTeam key={league.leagueId} league={league} drafts={drafts} setDrafts={setDrafts} />
      )}
    </LeagueGate>
  );
}

/** The time, kept close enough to show a player locking while the page is open. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

interface LeagueTeamProps {
  league: HomeLeague;
  drafts: Drafts;
  setDrafts: (update: (current: Drafts) => Drafts) => void;
}

function LeagueTeam({ league, drafts, setDrafts }: LeagueTeamProps) {
  const { leagueId, timeZone } = league;
  const now = useNow();
  const [chosenRound, setChosenRound] = useState<number | null>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  const next = useLineup(leagueId, 'next');
  const chosen = useLineup(leagueId, chosenRound ?? 1, chosenRound !== null);
  const query = chosenRound === null ? next : chosen;
  const forget = (key: string) => setDrafts(({ [key]: _gone, ...rest }) => rest);
  const save = useSaveLineup(leagueId, chosenRound ?? 'next', (savedRound) =>
    forget(`${leagueId}:${savedRound}`)
  );

  const data = query.data;
  const round = data?.requestedRound ?? chosenRound;
  const draftKey = `${leagueId}:${round}`;
  const draft = drafts[draftKey];
  const saved = data?.players ?? [];
  const editable = data !== undefined && isEditable(data);
  const assignments = data && draft && editable ? settleDraft(draft, data, now) : saved;
  const changes = countLineupChanges(saved, assignments);

  const change = (assigned: Assignment[] | null) => {
    setPick(null);
    save.reset();
    if (assigned)
      setDrafts((current) => ({
        ...current,
        // The page always shows these changes on top of the latest saved lineup.
        [draftKey]: { players: assigned, base: saved },
      }));
    else forget(draftKey);
  };

  const goToRound = async (to: number) => {
    if (changes > 0) {
      const leave = await confirm({
        title: `Discard your Round ${round} changes?`,
        message: `${plural(changes, 'change is', 'changes are')} not saved.`,
        action: 'Discard changes',
        destructive: true,
      });
      if (!leave) return;
    }
    change(null);
    setChosenRound(to === next.data?.requestedRound ? null : to);
  };

  const send = () => {
    if (round === null) return;
    save.mutate(
      { round, players: assignments, base: draft?.base ?? saved },
      {
        // The page now shows the squad and locks as they are, with the changes that still work on top.
        onError: async (error) => {
          if (!(error instanceof ApiError)) return;
          if (error.code !== 'LINEUP_CHANGED' && error.code !== 'INVALID_LINEUP') return;
          const latest = (await query.refetch()).data;
          if (latest) {
            setDrafts((current) =>
              current[draftKey]
                ? {
                    ...current,
                    [draftKey]: {
                      players: settleDraft(current[draftKey], latest, new Date()),
                      base: latest.players,
                    },
                  }
                : current
            );
          }
        },
      }
    );
  };

  const refusal = save.isError ? saveRefusal(save.error, data?.rosterPlayers ?? []) : null;
  return (
    <>
      <Screen
        onRefresh={query.refetch}
        footer={
          changes > 0 && data ? (
            <SaveBar
              changes={changes}
              refusal={refusal}
              saving={save.isPending}
              onSave={send}
              onDiscard={() => change(null)}
            />
          ) : null
        }
      >
        {next.data && round !== null ? (
          <RoundSwitcher
            rounds={next.data.rounds.map((entry) => ({
              round: entry.round,
              state: roundStateWord(entry, now),
            }))}
            round={round}
            onChange={(to) => void goToRound(to)}
          />
        ) : null}
        <QueryView query={query}>
          {(answer) => (
            <Lineup
              data={answer}
              assignments={assignments}
              changes={changes}
              refusal={changes > 0 ? null : refusal}
              justSaved={save.isSuccess && save.variables.round === answer.requestedRound}
              saving={save.isPending}
              timeZone={timeZone}
              now={now}
              onPick={setPick}
              onChange={change}
              onSave={send}
              onRound={(to) => void goToRound(to)}
            />
          )}
        </QueryView>
      </Screen>
      {pick && data ? (
        <PickSheet
          pick={pick}
          data={data}
          assignments={assignments}
          timeZone={timeZone}
          now={now}
          onChange={change}
          onClose={() => setPick(null)}
        />
      ) : null}
    </>
  );
}

interface LineupProps {
  data: LineupAnswer;
  assignments: readonly Assignment[];
  changes: number;
  refusal: string | null;
  justSaved: boolean;
  saving: boolean;
  timeZone: string;
  now: Date;
  onPick: (pick: Pick) => void;
  onChange: (next: Assignment[]) => void;
  onSave: () => void;
  onRound: (round: number) => void;
}

function Lineup(props: LineupProps) {
  const { data, assignments, changes, timeZone, now, onPick } = props;
  const router = useRouter();
  if (data.rosterPlayers.length === 0) {
    return (
      <Empty
        title="No players yet"
        message="Your squad fills up through the draft, waivers and trades."
        action={{ title: 'See players', onPress: () => router.push('/players') }}
      />
    );
  }

  const editable = isEditable(data);
  const spots = spotsOf(data);
  const byId = playersById(data);
  const departed = new Set(data.departedPlayers.map((player) => player.playerId));
  const selected = new Set(assignments.map((entry) => entry.playerId));
  const bench = data.rosterPlayers.filter((player) => !selected.has(player.playerId));
  const filled = editable ? fillEmptySpots(assignments, data, now) : [...assignments];
  const missing = editable ? unfillableSlots(filled, spots) : [];
  const openRound = data.rounds.find(
    (entry) => entry.lockState === 'OPEN' || entry.lockState === 'PUBLISHED_PENDING'
  );
  const lock = lockLine(data, timeZone, now);
  const unsavedDefault = editable && changes === 0 ? defaultLine(data) : null;
  const empties = filled.length - assignments.length;
  const otherRound =
    !editable && openRound && openRound.round !== data.requestedRound ? openRound.round : null;
  const openPlayer = (player: SquadPlayer) =>
    router.push({ pathname: '/player/[id]', params: { id: player.playerId } });

  const line = (player: SquadPlayer | undefined, spot: Spot | null) => {
    const lockedAt = player ? playerLockedAt(data, player.playerId, now) : null;
    const canPick = editable && lockedAt === null && !props.saving;
    return (
      <PlayerLine
        key={spot?.id ?? player?.playerId}
        code={spot ? slotCode(spot.slot) : undefined}
        spokenCode={spot ? `${slotName(spot.slot)} ${spot.slotIndex + 1}` : 'Bench'}
        name={player?.name ?? null}
        club={player?.club}
        position={player?.position}
        detail={player ? gameLine(player, timeZone) : null}
        warning={
          player && departed.has(player.playerId)
            ? 'Left your squad, still scores this round'
            : player?.injury?.label
        }
        locked={lockedAt ? `Locked ${formatLeagueTime(lockedAt, timeZone, 'day')}` : null}
        opens={!canPick && player !== undefined}
        accessibilityHint={
          canPick ? (spot ? 'Choose who plays here' : 'Choose a spot for them') : 'Opens their page'
        }
        onPress={
          canPick
            ? () =>
                onPick(
                  spot || !player
                    ? { kind: 'spot', spot: spot! }
                    : { kind: 'bench', playerId: player.playerId }
                )
            : player
              ? () => openPlayer(player)
              : undefined
        }
      />
    );
  };

  return (
    <>
      <Notice tone={lock.tone} message={lock.message} />
      {props.refusal ? (
        <Notice tone="error" message={`Lineup not saved. ${props.refusal}`} />
      ) : null}
      {props.justSaved && changes === 0 ? (
        <Notice message={`Round ${data.requestedRound} lineup saved.`} />
      ) : null}

      {unsavedDefault || missing.length || empties || otherRound ? (
        <View style={styles.actions}>
          {unsavedDefault ? <Text tone="secondary">{unsavedDefault}</Text> : null}
          {missing.length ? (
            <Text tone="secondary">
              Nobody fit in your squad can fill {missing.join(' or ').toLowerCase()}.
            </Text>
          ) : null}
          {empties ? (
            <Button
              title={`Fill ${plural(empties, 'empty spot', 'empty spots')}`}
              onPress={() => props.onChange(filled)}
              disabled={props.saving}
            />
          ) : null}
          {unsavedDefault ? (
            <Button
              title="Save this lineup"
              variant="outline"
              busy={props.saving}
              onPress={props.onSave}
            />
          ) : null}
          {otherRound ? (
            <Button
              title={`Set Round ${otherRound} lineup`}
              onPress={() => props.onRound(otherRound)}
            />
          ) : null}
        </View>
      ) : null}

      {data.opponentTeam ? (
        <Section title="Opponent">
          <Row
            title={data.opponentTeam.teamName}
            subtitle={
              data.opponentTeam.record
                ? `${data.opponentTeam.rank ? `${ordinal(data.opponentTeam.rank)}. ` : ''}${data.opponentTeam.record.wins} won, ${data.opponentTeam.record.losses} lost, ${data.opponentTeam.record.draws} drawn`
                : undefined
            }
            leading={
              <TeamBadge
                name={data.opponentTeam.teamName}
                logoUrl={data.opponentTeam.logoUrl}
                framing={data.opponentTeam.logoFraming}
              />
            }
            opens
            onPress={() =>
              router.push({
                pathname: '/teams/[memberId]',
                params: { memberId: data.opponentTeam!.memberId },
              })
            }
          />
        </Section>
      ) : null}

      {data.autosubs.length ? (
        <Section title="Automatic subs">
          {data.autosubs.map((sub) => (
            <Row
              key={sub.id}
              title={`${sub.replacementPlayerName ?? 'An interchange player'} came in`}
              subtitle={`For ${sub.outgoingPlayerName ?? 'a starter'}, who did not play`}
            />
          ))}
        </Section>
      ) : null}

      {groupSpots(spots).map((group) => (
        <Section
          key={group.slot}
          title={slotName(group.slot)}
          footer={
            group.slot === 'INTERCHANGE'
              ? 'An interchange player comes in when a starter does not play.'
              : undefined
          }
        >
          {group.spots.map((spot) => {
            const playerId = findAssignment(assignments, spot)?.playerId;
            return line(playerId ? byId.get(playerId) : undefined, spot);
          })}
        </Section>
      ))}

      <Section
        title="Bench"
        footer={
          bench.length ? 'Bench players do not score.' : 'Everyone in your squad is in this lineup.'
        }
      >
        {bench.map((player) => line(player, null))}
      </Section>
    </>
  );
}

function SaveBar({
  changes,
  refusal,
  saving,
  onSave,
  onDiscard,
}: {
  changes: number;
  refusal: string | null;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <View
      style={[
        styles.bar,
        // iOS draws its tab bar over the page. Android keeps the page above it.
        { paddingBottom: space.md + (Platform.OS === 'ios' ? insets.bottom : 0) },
      ]}
    >
      <View style={styles.barColumn}>
        {/* The server lists every player it refused, which can run longer than the screen. */}
        <ScrollView style={{ maxHeight: height * 0.25 }}>
          <Text
            variant={refusal ? 'body' : 'strong'}
            tone={refusal ? 'danger' : 'default'}
            accessibilityLiveRegion="polite"
          >
            {refusal
              ? `Not saved. ${refusal}`
              : `${plural(changes, 'change', 'changes')} not saved`}
          </Text>
        </ScrollView>
        <View style={styles.barButtons}>
          <Button
            title="Discard"
            variant="outline"
            disabled={saving}
            onPress={onDiscard}
            style={styles.barButton}
          />
          <Button title="Save lineup" busy={saving} onPress={onSave} style={styles.barButton} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { paddingHorizontal: space.lg, gap: space.md },
  bar: {
    paddingTop: space.md,
    paddingHorizontal: space.lg,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.hairline,
  },
  barColumn: { width: '100%', maxWidth: maxContentWidth, alignSelf: 'center', gap: space.sm },
  barButtons: { flexDirection: 'row', gap: space.md },
  barButton: { flex: 1 },
});
