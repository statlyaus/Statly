import { useState } from 'react';

/** Pull to refresh that spins only for the coach's own pull, never for a live update. */
export function usePull(reload: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  return {
    refreshing,
    onRefresh: () => {
      setRefreshing(true);
      void reload().finally(() => setRefreshing(false));
    },
  };
}
