import { useState } from 'react';

/**
 * Spinner state for a pull. A background refresh must not show the spinner, so this is not the
 * query's own `isRefetching`.
 */
export function usePullToRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  return {
    refreshing,
    onRefresh: () => {
      setRefreshing(true);
      void refetch().finally(() => setRefreshing(false));
    },
  };
}
