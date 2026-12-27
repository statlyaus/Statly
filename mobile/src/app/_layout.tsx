import { QueryClientProvider } from '@tanstack/react-query';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';

import { connectQueryClient, queryClient } from '~/api/queryClient';
import { AuthProvider, useAuth } from '~/auth/AuthProvider';
import { LeagueProvider } from '~/league/LeagueProvider';
import { startCrashReports, withCrashReports } from '~/lib/crashReports';
import { PushClient } from '~/push/PushClient';
import { colors } from '~/theme';

export { RouteError as ErrorBoundary } from '~/ui/RouteError';

export const unstable_settings = { anchor: '(tabs)' };

void SplashScreen.preventAutoHideAsync();
startCrashReports();
connectQueryClient();

const theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.cobalt,
    background: colors.page,
    card: colors.white,
    text: colors.ink,
    border: colors.hairline,
  },
};

function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={theme}>
        <AuthProvider>
          <LeagueProvider>
            <StatusBar style="dark" />
            <Pages />
            <PushClient />
          </LeagueProvider>
        </AuthProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

function Pages() {
  const { user, loading } = useAuth();
  useEffect(() => {
    if (!loading) SplashScreen.hide();
  }, [loading]);
  if (loading) return null;

  return (
    <Stack
      screenOptions={{
        headerBackButtonDisplayMode: 'minimal',
        headerStyle: { backgroundColor: colors.page },
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Protected guard={user !== null} redirectTo="(auth)">
        {/* The title is what a screen reader calls the back button on the pages opened from a tab. */}
        <Stack.Screen name="(tabs)" options={{ title: 'Statly', headerShown: false }} />
        <Stack.Screen
          name="leagues/index"
          options={{ title: 'Your leagues', presentation: 'modal' }}
        />
        <Stack.Screen
          name="leagues/new"
          options={{ title: 'Create a league', presentation: 'modal' }}
        />
        <Stack.Screen name="ladder" options={{ title: 'Ladder' }} />
        <Stack.Screen name="teams/index" options={{ title: 'Teams' }} />
        <Stack.Screen name="teams/[memberId]" options={{ title: 'Team' }} />
        <Stack.Screen name="player/[id]" options={{ title: 'Player' }} />
        <Stack.Screen
          name="claim/[playerId]"
          options={{ title: 'Add player', presentation: 'modal' }}
        />
        <Stack.Screen name="trades/index" options={{ title: 'Trades' }} />
        <Stack.Screen name="trades/new" options={{ title: 'Offer a trade' }} />
        <Stack.Screen name="trades/[tradeId]" options={{ title: 'Trade offer' }} />
        <Stack.Screen name="waivers" options={{ title: 'Waivers' }} />
        <Stack.Screen name="draft/[draftId]" options={{ title: 'Draft' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
        <Stack.Screen name="chat/[conversationId]" options={{ title: '' }} />
        <Stack.Screen name="chat/new" options={{ title: 'New message', presentation: 'modal' }} />
        <Stack.Screen name="chat/standards" options={{ title: 'Chat rules' }} />
        <Stack.Screen name="chat/report" options={{ title: 'Report', presentation: 'modal' }} />
        <Stack.Screen name="chat/posts/[postId]" options={{ title: 'Post' }} />
        <Stack.Screen
          name="chat/posts/new"
          options={{ title: 'New post', presentation: 'modal' }}
        />
        <Stack.Screen name="account/index" options={{ title: 'Account' }} />
        <Stack.Screen name="account/notifications" options={{ title: 'Notification settings' }} />
        <Stack.Screen name="account/blocked" options={{ title: 'Blocked coaches' }} />
        <Stack.Screen name="account/delete" options={{ title: 'Delete account' }} />
      </Stack.Protected>
      <Stack.Protected guard={user === null}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>
      {/* An invite link opens for everyone: a signed-out coach is asked to sign in first. */}
      <Stack.Screen
        name="leagues/join"
        options={{ title: 'Join a league', presentation: 'modal' }}
      />
    </Stack>
  );
}

export default withCrashReports(RootLayout);
