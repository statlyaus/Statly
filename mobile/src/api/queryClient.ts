import NetInfo from '@react-native-community/netinfo';
import { focusManager, onlineManager, QueryClient } from '@tanstack/react-query';
import { AppState } from 'react-native';

import { ApiError } from './client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // A refusal is an answer. Only a lost connection or a server fault is worth another go.
      retry: (failures, error) =>
        failures < 2 && error instanceof ApiError && (error.offline || error.status >= 500),
    },
    mutations: { retry: false },
  },
});

/** Refetch when the app comes back to the front or back online. Call once at start-up. */
export function connectQueryClient(): void {
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => setOnline(state.isConnected !== false))
  );
  AppState.addEventListener('change', (state) => focusManager.setFocused(state === 'active'));
}
