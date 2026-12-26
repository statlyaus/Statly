import { useState } from 'react';

/**
 * Spinner state for a pull. A background refresh must not show the spinner, so this is not the
 * query's own `isRefetching`: iOS moves a hidden page down a little further each time that turns on.
 */
export function usePullToRefresh(refetch?: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  return {
    refreshing,
    onRefresh: () => {
      if (!refetch) return;
      setRefreshing(true);
      void refetch().finally(() => setRefreshing(false));
    },
  };
}
