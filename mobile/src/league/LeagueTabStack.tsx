import { Stack, useRouter } from 'expo-router';
import { Platform } from 'react-native';

import { colors } from '~/theme';
import { HeaderButton } from '~/ui/HeaderButton';

import { useLeague } from './LeagueProvider';

/**
 * One tab: the platform's own navigation bar, a large title on iOS, and the league switcher on the
 * left wherever a coach has more than one league.
 */
export function LeagueTabStack({ title }: { title: string }) {
  const router = useRouter();
  const { home, league } = useLeague();
  const several = (home.data?.leagues.length ?? 0) > 1;
  return (
    <Stack
      screenOptions={{
        headerLargeTitle: Platform.OS === 'ios',
        headerStyle: { backgroundColor: colors.page },
        headerLargeStyle: { backgroundColor: colors.page },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen
        name="index"
        options={{
          title,
          headerLeft: several
            ? () => (
                <HeaderButton
                  icon="swap-horizontal"
                  label={`Change league. Showing ${league?.leagueName ?? 'none'}.`}
                  onPress={() => router.push('/leagues')}
                />
              )
            : undefined,
          headerRight: () => (
            <HeaderButton
              icon="person-circle-outline"
              label="Your account"
              onPress={() => router.push('/account')}
            />
          ),
        }}
      />
    </Stack>
  );
}
