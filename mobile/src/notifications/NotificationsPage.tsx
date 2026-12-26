import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';

import { formatLeagueTime } from '@/lib/leagueTime';

import { usePull } from '~/chat/usePull';
import { useLeague } from '~/league/LeagueProvider';
import { Badge } from '~/ui/Badge';
import { Button, confirmHaptic } from '~/ui/Button';
import { Row, Section } from '~/ui/List';
import { Notice } from '~/ui/Notice';
import { Screen } from '~/ui/Screen';
import { Empty, errorMessage, QueryView } from '~/ui/States';

import { getNotifications, markNotificationsRead, notificationsQueryKey } from './notificationsApi';
import { KIND_LABELS, noticeHref } from './notificationsModel';
import type { NotificationItem } from './notificationsTypes';

/** Notices from every league. Opening one also moves the app to its league. */
export default function NotificationsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { home, selectLeague } = useLeague();
  const notices = useQuery({
    queryKey: notificationsQueryKey,
    queryFn: ({ signal }) => getNotifications(signal),
    refetchInterval: 60_000,
  });
  const pull = usePull(notices.refetch);
  const markRead = useMutation({
    mutationFn: markNotificationsRead,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: notificationsQueryKey }),
  });

  function open(item: NotificationItem) {
    if (!item.read) markRead.mutate({ ids: [item.id] });
    selectLeague(item.leagueId);
    router.push(noticeHref(item));
  }

  return (
    <Screen {...pull}>
      {markRead.isError ? (
        <Notice tone="error" message={`Not marked as read. ${errorMessage(markRead.error)}`} />
      ) : null}
      <QueryView query={notices}>
        {({ items, unread }) =>
          items.length ? (
            <Section
              title={unread ? `${unread} new` : 'All read'}
              action={
                unread ? (
                  <Button
                    title="Mark all read"
                    variant="plain"
                    busy={markRead.isPending}
                    onPress={() => markRead.mutate({ all: true }, { onSuccess: confirmHaptic })}
                  />
                ) : null
              }
            >
              {items.map((item) => {
                const timeZone = home.data?.leagues.find(
                  (league) => league.leagueId === item.leagueId
                )?.timeZone;
                const about = `${KIND_LABELS[item.kind]} · ${item.leagueName} · ${formatLeagueTime(item.createdAt, timeZone)}`;
                return (
                  <Row
                    key={item.id}
                    title={item.title}
                    subtitle={about}
                    accessibilityLabel={[item.read ? null : 'New', item.title, about]
                      .filter(Boolean)
                      .join(', ')}
                    trailing={item.read ? null : <Badge label="New" tone="info" />}
                    opens
                    onPress={() => open(item)}
                  />
                );
              })}
            </Section>
          ) : (
            <Empty
              title="Nothing yet"
              message="Mentions, replies to your posts and your commissioner’s announcements show here."
              action={{ title: 'Open chat', onPress: () => router.navigate('/chat') }}
            />
          )
        }
      </QueryView>
    </Screen>
  );
}
