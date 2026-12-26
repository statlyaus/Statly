import * as WebBrowser from 'expo-web-browser';
import type { ReactElement } from 'react';
import { View } from 'react-native';

import { formatLeagueTime } from '@/lib/leagueTime';

import { links } from '~/config';
import { plural } from '~/lib/words';
import { space } from '~/theme';
import { Badge } from '~/ui/Badge';
import { Button } from '~/ui/Button';
import { Row, Section } from '~/ui/List';
import { Screen } from '~/ui/Screen';
import { Text } from '~/ui/Text';

import { spokenClock, type DraftRoom } from './draftModel';
import { useTimed } from './useDraft';

interface LobbyPanelProps {
  room: DraftRoom;
  memberId: string | null;
  manages: boolean;
  onStart: () => void;
  starting: boolean;
  onRefresh: () => void;
  refreshing: boolean;
  header: ReactElement;
}

/** Before the first pick: when it starts, how it runs and who is in. */
export function LobbyPanel({
  room,
  memberId,
  manages,
  onStart,
  starting,
  onRefresh,
  refreshing,
  header,
}: LobbyPanelProps) {
  const upcoming = useTimed(() => !!room.startAt && Date.parse(room.startAt) > Date.now());
  const { DEF, MID, RUC, FWD, BENCH } = room.limits;
  const spots = room.maxTeams - room.memberCount;
  return (
    <Screen onRefresh={onRefresh} refreshing={refreshing}>
      {header}
      <Section
        title="Draft day"
        footer="If a clock runs out, Statly drafts for that team: their queue first, then the best-rated player who fits."
      >
        <Row title="Starts" subtitle={startLine(room, upcoming)} />
        <Row title="Time for each pick" value={spokenClock(room.pickSeconds)} />
        <Row
          title="Order"
          subtitle={
            room.draftType === 'SNAKE'
              ? 'Snake: the order turns around each round'
              : 'The same order every round'
          }
        />
        <Row
          title="Each team drafts"
          subtitle={`${DEF} DEF, ${MID} MID, ${RUC} RUC, ${FWD} FWD and ${BENCH} bench`}
        />
      </Section>

      {room.blockers.length ? (
        <Section title="Before it can start">
          {room.blockers.map((blocker) => (
            <Row key={blocker.id ?? blocker.code} title={blocker.message} />
          ))}
        </Section>
      ) : null}

      <Section
        title="Pick order"
        footer={
          spots > 0
            ? `${plural(room.memberCount, 'team', 'teams')} in. ${plural(spots, 'spot', 'spots')} left. The order can change until the draft starts.`
            : 'Every team is in. The order can change until the draft starts.'
        }
      >
        {room.teams.map((team) => (
          <Row
            key={team.memberId}
            title={team.name}
            accessibilityLabel={`Pick ${team.slot}, ${team.name}${team.memberId === memberId ? ', your team' : ''}`}
            leading={
              <Text tone="secondary" style={{ minWidth: 24, fontVariant: ['tabular-nums'] }}>
                {team.slot}
              </Text>
            }
            trailing={team.memberId === memberId ? <Badge label="You" tone="yours" /> : null}
          />
        ))}
      </Section>

      {manages ? (
        <View style={{ paddingHorizontal: space.lg, gap: space.sm }}>
          <Button title="Start the draft now" onPress={onStart} busy={starting} />
          <Button
            title="Change the time, order or settings on the website"
            variant="plain"
            onPress={() =>
              void WebBrowser.openBrowserAsync(`${links.league(room.leagueId)}?tab=draft`)
            }
          />
        </View>
      ) : null}
    </Screen>
  );
}

function startLine(room: DraftRoom, upcoming: boolean): string {
  if (!room.startAt) return 'Your commissioner has not set a time';
  const time = formatLeagueTime(room.startAt, room.timeZone);
  return upcoming
    ? time
    : `It was set for ${time}. Your commissioner can start it now or set a new time.`;
}
