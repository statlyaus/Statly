'use client';

import { createContext, useContext, type ReactNode } from 'react';

import type { TradesListRow } from './tradesListQuery';

const Rows = createContext<readonly TradesListRow[]>([]);

/**
 * Holds every trade for the list page, so its filters and search change the list without waiting for the
 * server. The route's layout renders it: Next.js keeps a layout while only the address's query changes,
 * so the trades are sent once, not with every filter.
 */
export function TradesRowsProvider({
  rows,
  children,
}: {
  rows: readonly TradesListRow[];
  children: ReactNode;
}) {
  return <Rows value={rows}>{children}</Rows>;
}

export const useTradesRows = () => useContext(Rows);
