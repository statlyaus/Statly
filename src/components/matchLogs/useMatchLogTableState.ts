'use client';

import { useMemo, useState } from 'react';
import type { MatchLog } from '@/types/matchLogs';
import type { FilterState, QuickFilter, SortDirection, SortField } from './matchLogTableTypes';
import type { MatchLogTableProps } from './matchLogTableTypes';

/** Sort, quick filter, filter fields and summary figures for the match log table. */
export function useMatchLogTableState({
  matchLogs,
  playerName,
  isLoading = false,
  onRefresh,
  onMatchSelect,
  className = '',
  showAdvancedStats = false,
  compact = false,
}: MatchLogTableProps) {
  const [sortField, setSortField] = useState<SortField>('season');
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const [showFilters, setShowFilters] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState<MatchLog | null>(null);
  const [quickFilter, setQuickFilter] = useState<QuickFilter>('all');
  const [filters, setFilters] = useState<FilterState>({
    searchTerm: '',
    minStatlyValue: '',
    maxStatlyValue: '',
    result: 'all',
    minRound: '',
    maxRound: '',
  });

  // Calculate statistics
  const stats = useMemo(() => {
    if (!matchLogs || matchLogs.length === 0) return null;

    const statlyValues = matchLogs
      .map((log) => log.totalValue)
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
    const goals = matchLogs.map((log) => log.goals || 0);
    const disposals = matchLogs.map((log) => log.disposals || 0);
    const tackles = matchLogs.map((log) => log.tackles || 0);
    const clearances = matchLogs.map((log) => log.clearances || 0);

    return {
      totalMatches: matchLogs.length,
      avgStatlyValue:
        statlyValues.length > 0
          ? statlyValues.reduce((a, b) => a + b, 0) / statlyValues.length
          : null,
      bestStatlyValue: statlyValues.length > 0 ? Math.max(...statlyValues) : null,
      totalGoals: goals.reduce((a, b) => a + b, 0),
      avgGoals: (goals.reduce((a, b) => a + b, 0) / matchLogs.length).toFixed(1),
      avgDisposals: Math.round(disposals.reduce((a, b) => a + b, 0) / matchLogs.length),
      avgTackles: (tackles.reduce((a, b) => a + b, 0) / matchLogs.length).toFixed(1),
      avgClearances: (clearances.reduce((a, b) => a + b, 0) / matchLogs.length).toFixed(1),
      wins: matchLogs.filter((log) => log.result === 'W').length,
      losses: matchLogs.filter((log) => log.result === 'L').length,
      draws: matchLogs.filter((log) => log.result === 'D').length,
    };
  }, [matchLogs]);

  const quickFilterCounts = useMemo<Record<QuickFilter, number>>(() => {
    const hasCategoryData = (log: MatchLog) =>
      [
        log.goals,
        log.disposals,
        log.marks,
        log.tackles,
        log.clearances,
        log.inside50s,
        log.rebound50s,
        log.hitouts,
      ].some((value) => typeof value === 'number' && value > 0);

    return {
      all: matchLogs.length,
      withValue: matchLogs.filter(
        (log) => typeof log.totalValue === 'number' && Number.isFinite(log.totalValue)
      ).length,
      categoryData: matchLogs.filter(hasCategoryData).length,
      zeroValue: matchLogs.filter(
        (log) => typeof log.totalValue !== 'number' || !Number.isFinite(log.totalValue)
      ).length,
    };
  }, [matchLogs]);

  // Filter and sort data
  const filteredAndSortedLogs = useMemo(() => {
    let filtered = [...matchLogs];

    // Apply filters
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
      filtered = filtered.filter(
        (log) =>
          typeof log.totalValue === 'number' &&
          Number.isFinite(log.totalValue) &&
          log.totalValue >= min
      );
    }

    if (filters.maxStatlyValue) {
      const max = Number(filters.maxStatlyValue);
      filtered = filtered.filter(
        (log) =>
          typeof log.totalValue === 'number' &&
          Number.isFinite(log.totalValue) &&
          log.totalValue <= max
      );
    }

    if (filters.result !== 'all') {
      filtered = filtered.filter((log) => log.result === filters.result);
    }

    if (filters.minRound) {
      filtered = filtered.filter((log) => log.round >= parseInt(filters.minRound));
    }

    if (filters.maxRound) {
      filtered = filtered.filter((log) => log.round <= parseInt(filters.maxRound));
    }

    if (quickFilter === 'withValue') {
      filtered = filtered.filter(
        (log) => typeof log.totalValue === 'number' && Number.isFinite(log.totalValue)
      );
    } else if (quickFilter === 'categoryData') {
      filtered = filtered.filter((log) =>
        [
          log.goals,
          log.disposals,
          log.marks,
          log.tackles,
          log.clearances,
          log.inside50s,
          log.rebound50s,
          log.hitouts,
        ].some((value) => typeof value === 'number' && value > 0)
      );
    } else if (quickFilter === 'zeroValue') {
      filtered = filtered.filter(
        (log) => typeof log.totalValue !== 'number' || !Number.isFinite(log.totalValue)
      );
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
    setFilters({
      searchTerm: '',
      minStatlyValue: '',
      maxStatlyValue: '',
      result: 'all',
      minRound: '',
      maxRound: '',
    });
  };

  const activeFilterCount = [
    quickFilter !== 'all' ? quickFilter : '',
    filters.searchTerm,
    filters.minStatlyValue,
    filters.maxStatlyValue,
    filters.minRound,
    filters.maxRound,
    filters.result !== 'all' ? filters.result : '',
  ].filter(Boolean).length;

  const sortOptions: Array<{ field: SortField; label: string }> = [
    { field: 'season', label: 'Season' },
    { field: 'round', label: 'Round' },
    { field: 'opponent', label: 'Opponent' },
    { field: 'totalValue', label: 'Statly Z' },
    { field: 'disposals', label: 'Disposals' },
    { field: 'marks', label: 'Marks' },
    { field: 'tackles', label: 'Tackles' },
    { field: 'clearances', label: 'Clearances' },
  ];
  const quickFilterLabels: Record<QuickFilter, string> = {
    all: 'All',
    withValue: 'Scored',
    categoryData: 'Categories',
    zeroValue: 'Unscored',
  };

  return {
    matchLogs,
    playerName,
    isLoading,
    onRefresh,
    onMatchSelect,
    className,
    showAdvancedStats,
    compact,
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
    setFilters,
    stats,
    quickFilterCounts,
    filteredAndSortedLogs,
    handleSort,
    handleFilterChange,
    clearFilters,
    activeFilterCount,
    sortOptions,
    quickFilterLabels,
  };
}

export type MatchLogTableState = ReturnType<typeof useMatchLogTableState>;
