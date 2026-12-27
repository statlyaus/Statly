'use client';

import { useMemo, useState } from 'react';
import type { MatchLog } from '@/types/matchLogs';
import { average, readMatchStatlyValue } from '../players/playerDetailHelpers';
import type {
  FilterState,
  MatchLogTableProps,
  SortDirection,
  SortField,
} from './matchLogTableTypes';

const noFilters: FilterState = { searchTerm: '', minStatlyValue: '', maxStatlyValue: '' };

const isScored = (log: MatchLog) => readMatchStatlyValue(log) !== null;

export const quickFilters = {
  all: { label: 'All', matches: () => true },
  withValue: { label: 'Scored', matches: isScored },
  categoryData: {
    label: 'Categories',
    matches: (log) =>
      [
        log.goals,
        log.disposals,
        log.marks,
        log.tackles,
        log.clearances,
        log.inside50s,
        log.rebound50s,
        log.hitouts,
      ].some((value) => typeof value === 'number' && value > 0),
  },
  zeroValue: { label: 'Unscored', matches: (log) => !isScored(log) },
} satisfies Record<string, { label: string; matches: (log: MatchLog) => boolean }>;

export type QuickFilter = keyof typeof quickFilters;

/** Sort, quick filter, filter fields and the average Statly Z for the match log table. */
export function useMatchLogTableState({ matchLogs, playerName, onRefresh }: MatchLogTableProps) {
  const [sortField, setSortField] = useState<SortField>('season');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [showFilters, setShowFilters] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState<MatchLog | null>(null);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [filters, setFilters] = useState<FilterState>(noFilters);

  const averageZ = useMemo(
    () =>
      average(
        matchLogs.map(readMatchStatlyValue).filter((value): value is number => value !== null)
      ),
    [matchLogs]
  );

  // Filter and sort data
  const filteredAndSortedLogs = useMemo(() => {
    let filtered = matchLogs.filter(quickFilters[quickFilter].matches);

    if (filters.searchTerm) {
      const normalizedSearch = filters.searchTerm.toLowerCase();
      filtered = filtered.filter(
        (log) =>
          log.opponent.toLowerCase().includes(normalizedSearch) ||
          log.venue?.toLowerCase().includes(normalizedSearch) ||
          String(log.season ?? '').includes(normalizedSearch) ||
          String(log.round ?? '').includes(normalizedSearch)
      );
    }

    if (filters.minStatlyValue) {
      const min = Number(filters.minStatlyValue);
      filtered = filtered.filter((log) => (readMatchStatlyValue(log) ?? -Infinity) >= min);
    }

    if (filters.maxStatlyValue) {
      const max = Number(filters.maxStatlyValue);
      filtered = filtered.filter((log) => (readMatchStatlyValue(log) ?? Infinity) <= max);
    }

    // Sort data
    filtered.sort((a, b) => {
      let aValue = a[sortField];
      let bValue = b[sortField];

      // Handle null/undefined values
      if (aValue == null && bValue == null) return 0;
      if (aValue == null) return sortDirection === 'asc' ? -1 : 1;
      if (bValue == null) return sortDirection === 'asc' ? 1 : -1;

      if (typeof aValue === 'string' && typeof bValue === 'string') {
        aValue = aValue.toLowerCase();
        bValue = bValue.toLowerCase();
      }

      if (aValue < bValue) return sortDirection === 'asc' ? -1 : 1;
      if (aValue > bValue) return sortDirection === 'asc' ? 1 : -1;
      const seasonDelta = (a.season ?? 0) - (b.season ?? 0);
      if (seasonDelta !== 0) return sortDirection === 'asc' ? seasonDelta : -seasonDelta;
      const roundDelta = (a.round ?? 0) - (b.round ?? 0);
      if (roundDelta !== 0) return sortDirection === 'asc' ? roundDelta : -roundDelta;
      return a.opponent.localeCompare(b.opponent);
    });

    return filtered;
  }, [matchLogs, filters, quickFilter, sortField, sortDirection]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('desc');
    }
  };

  const handleFilterChange = (key: keyof FilterState, value: string) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const clearFilters = () => {
    setQuickFilter('all');
    setFilters(noFilters);
  };

  const activeFilterCount =
    Object.values(filters).filter(Boolean).length + (quickFilter === 'all' ? 0 : 1);

  return {
    matchLogs,
    playerName,
    onRefresh,
    sortField,
    setSortField,
    sortDirection,
    setSortDirection,
    showFilters,
    setShowFilters,
    selectedMatch,
    setSelectedMatch,
    quickFilter,
    setQuickFilter,
    filters,
    averageZ,
    filteredAndSortedLogs,
    handleSort,
    handleFilterChange,
    clearFilters,
    activeFilterCount,
  };
}

export type MatchLogTableState = ReturnType<typeof useMatchLogTableState>;
