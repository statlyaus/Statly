'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

/**
 * Whether the search box holds a search the server has not counted yet. The filter form sits outside
 * the list, and the counts in its options come from the server, so they step aside until it answers.
 * (CSS cannot hide part of an option; the rail's counts use `data-search-uncounted` instead.)
 */
const Uncounted = createContext<{
  readonly uncounted: boolean;
  readonly setUncounted: (uncounted: boolean) => void;
}>({ uncounted: false, setUncounted: () => {} });

export function SearchCountedProvider({ children }: { children: ReactNode }) {
  const [uncounted, setUncounted] = useState(false);
  return <Uncounted value={{ uncounted, setUncounted }}>{children}</Uncounted>;
}

/** The search box says whether its search is still to be counted. */
export function useReportUncounted(uncounted: boolean) {
  const { setUncounted } = useContext(Uncounted);
  useEffect(() => {
    setUncounted(uncounted);
    return () => setUncounted(false);
  }, [uncounted, setUncounted]);
}

/** An option's count, " (12)", or nothing while it would not match the list. */
export function OptionCount({ n }: { n: number }) {
  return useContext(Uncounted).uncounted ? null : ` (${n})`;
}
