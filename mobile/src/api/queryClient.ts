import NetInfo from '@react-native-community/netinfo';
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';

import { ApiError } from './client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Ask even when the phone says it is offline. The default holds the request with no word, so a
      // save looked like it was still going; this way it fails and says why.
      networkMode: 'always',
      // Off by default with networkMode 'always'.
      refetchOnReconnect: true,
      staleTime: 30_000,
      // A refusal is an answer. Only a lost connection or a server fault is worth another go.
      retry: (failures, error) =>
        failures < 2 && error instanceof ApiError && (error.offline || error.status >= 500),
    },
    mutations: { networkMode: 'always', retry: false },
  },
});

/** Refetch when the app comes back to the front or back online. Call once at start-up. */
export function connectQueryClient(): void {
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => setOnline(state.isConnected !== false))
  );
  AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
}
