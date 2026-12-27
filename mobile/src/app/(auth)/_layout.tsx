import { Stack } from 'expo-router';

import { colors } from '~/theme';

export const unstable_settings = { anchor: 'sign-in' };

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        title: '',
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.page },
        headerBackButtonDisplayMode: 'minimal',
      }}
    >
      <Stack.Screen name="sign-in" options={{ headerShown: false }} />
    </Stack>
  );
}
