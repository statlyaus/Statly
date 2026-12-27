'use client';

import { useRefreshOnReturn } from './useRefreshOnReturn';

/** The hook for a page that is otherwise rendered on the server. */
export function RefreshOnReturn(): null {
  useRefreshOnReturn();
  return null;
}
