import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Linking } from 'react-native';
import { useState } from 'react';

import type { HomeLeague } from '~/api/types';
import { useAuth } from '~/auth/AuthProvider';
import { useLeague } from '~/league/LeagueProvider';
import { PUSH_REASON } from '~/push/PushCard';
import { usePush } from '~/push/usePush';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { Empty, errorMessage, QueryView } from '~/ui/States';

import { loadLeagueMembers, saveLeagueSwitches, saveSocialSwitches } from './accountApi';
import {
  LEAGUE_SWITCHES,
  readSwitches,
  SOCIAL_SWITCHES,
  withSwitch,
  type NotificationSwitches,
  type SwitchId,
} from './notificationModel';
import { SwitchRow } from './SwitchRow';

export default function NotificationSettingsPage() {
  const router = useRouter();
  const { home, league } = useLeague();
  if (league) return <LeagueSettings key={league.leagueId} league={league} />;
  return (
    <Screen onRefresh={() => void home.refetch()} refreshing={home.isRefetching}>
      <DeviceSection />
      <QueryView query={home}>
        {() => (
          <Empty
            title="No league yet"
            message="Each league has its own notification settings. They show here once you are in one."
            action={{ title: 'Join a league', onPress: () => router.push('/leagues/join') }}
          />
        )}
      </QueryView>
    </Screen>
  );
}

/** Whether the system lets Statly notify this device at all. Hidden where the build cannot send. */
function DeviceSection() {
  const { permission, registration, turnOn } = usePush();
  const [asking, setAsking] = useState(false);
  if (permission === null) return null;
  if (permission === 'ask') {
    return (
      <Section title="This device" footer={PUSH_REASON}>
        <Row
          title="Turn on notifications"
          tone="link"
          disabled={asking}
          onPress={() => {
            setAsking(true);
            void turnOn().finally(() => setAsking(false));
          }}
        />
      </Section>
    );
  }
  const blocked = permission === 'blocked';
  return (
    <Section
      title="This device"
      footer={
        blocked
          ? 'Notifications from Statly are turned off in this device’s settings. Turn them on there and come back.'
          : undefined
      }
    >
      <Row title="Notifications" value={blocked ? 'Off' : 'On'} />
      {!blocked && registration.isError ? (
        <Row
          title="This device is not set up yet"
          subtitle="Statly could not register it, so nothing arrives here. Tap to try again."
          tone="danger"
          disabled={registration.isFetching}
          onPress={() => void registration.refetch()}
        />
      ) : null}
      <Row title="Open device settings" tone="link" onPress={() => void Linking.openSettings()} />
    </Section>
  );
}

function LeagueSettings({ league }: { league: HomeLeague }) {
  const router = useRouter();
  const { user } = useAuth();
  const { home } = useLeague();
  const queryClient = useQueryClient();
  const { leagueId, leagueName } = league;
  const queryKey = ['account', 'notification-switches', leagueId, user?.uid];
  const settings = useQuery({
    queryKey,
    queryFn: async ({ signal }) =>
      readSwitches(await loadLeagueMembers(leagueId, signal), user?.uid),
  });

  const change = (id: SwitchId, on: boolean) =>
    queryClient.setQueryData<NotificationSwitches | null>(
      queryKey,
      (current) => current && withSwitch(current, id, on)
    );
  const save = useMutation({
    // One at a time, each sending every switch as it now stands, so quick taps cannot undo another.
    scope: { id: `notification-switches-${leagueId}` },
    mutationFn: async ({ id }: { id: SwitchId; on: boolean }) => {
      const now = queryClient.getQueryData<NotificationSwitches | null>(queryKey);
      if (!now) return;
      await (id.group === 'league'
        ? saveLeagueSwitches(leagueId, now.league)
        : saveSocialSwitches(leagueId, now.social));
    },
    onMutate: async ({ id, on }) => {
      await queryClient.cancelQueries({ queryKey });
      change(id, on);
    },
    onError: (_error, { id, on }) => change(id, !on),
  });

  const rows = (words: typeof LEAGUE_SWITCHES, { league, social }: NotificationSwitches) =>
    words.map(({ id, title, detail }) => (
      <SwitchRow
        key={id.key}
        title={title}
        detail={detail}
        value={id.group === 'league' ? league[id.key] : social[id.key]}
        onChange={(on) => save.mutate({ id, on })}
      />
    ));

  // Beside the switch that went back, as the page is longer than a phone.
  const failed = save.isError ? save.variables.id : null;
  const failure = (
    <Notice tone="error" message={`That switch was not saved. ${errorMessage(save.error)}`} />
  );
  const emailFailed = failed?.key === 'emailNotifications';

  return (
    <Screen onRefresh={() => void settings.refetch()} refreshing={settings.isRefetching}>
      <DeviceSection />
      {(home.data?.leagues.length ?? 0) > 1 ? (
        <Section footer="Each league has its own settings.">
          <Row
            title="League"
            value={leagueName}
            opens
            onPress={() => router.push('/leagues')}
            accessibilityHint="Change league"
          />
        </Section>
      ) : null}
      <QueryView query={settings}>
        {(switches) =>
          switches ? (
            <>
              <Section title="League" footer={`For ${leagueName} only.`}>
                {rows(LEAGUE_SWITCHES, switches)}
              </Section>
              {failed?.group === 'league' && !emailFailed ? failure : null}
              <Section
                title="Chat and message board"
                footer="To stop messages from one coach, block them."
              >
                {rows(SOCIAL_SWITCHES, switches)}
              </Section>
              {failed?.group === 'social' ? failure : null}
              <Section
                title="Email"
                footer="Trade offers and results, sent to your account’s address once it is verified."
              >
                <SwitchRow
                  title="League emails"
                  value={switches.league.emailNotifications}
                  onChange={(on) =>
                    save.mutate({ id: { group: 'league', key: 'emailNotifications' }, on })
                  }
                />
              </Section>
              {emailFailed ? failure : null}
            </>
          ) : (
            <Empty
              title="No team in this league"
              message="Notification settings belong to a team. Change to a league you play in."
              action={{ title: 'Change league', onPress: () => router.push('/leagues') }}
            />
          )
        }
      </QueryView>
    </Screen>
  );
}
