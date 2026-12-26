import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import type { HomeLeague } from '~/api/types';
import { Button } from '~/ui/Button';
import { Screen } from '~/ui/Screen';
import { Empty, QueryView } from '~/ui/States';

import { useLeague } from './LeagueProvider';

/** Shows a tab only once there is a league for it, and says how to get one when there is not. */
export function LeagueGate({ children }: { children: (league: HomeLeague) => ReactNode }) {
  const router = useRouter();
  const { home, league } = useLeague();
  if (league) return children(league);
  return (
    <Screen onRefresh={() => void home.refetch()} refreshing={home.isRefetching}>
      <QueryView query={home}>
        {() => (
          <View>
            <Empty
              title="No league yet"
              message="Join a mate’s league with the invite code they send you, or start your own."
              action={{ title: 'Join a league', onPress: () => router.push('/leagues/join') }}
            />
            <Button
              title="Create a league"
              variant="plain"
              onPress={() => router.push('/leagues/new')}
            />
          </View>
        )}
      </QueryView>
    </Screen>
  );
}
