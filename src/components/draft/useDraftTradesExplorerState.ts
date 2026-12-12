'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  buildClubOptions,
  formatClubLabel,
  isValueBearingSummary,
  normalizeQuery,
  updateSearchParam,
} from './draftTradesExplorerHelpers';

import type { DraftTradesExplorerProps } from './draftTradesExplorerHelpers';
import { useTradeDetailLoader } from './useTradeDetailLoader';
import { useTradesExplorerMotion } from './useTradesExplorerMotion';

/** URL-backed filters, selection and derived figures for the AFL trade explorer. */
export function useDraftTradesExplorerState({
  year,
  yearOptions,
  trades,
  initialSearchString,
  atTradeValueResponse,
  currentValueResponse,
}: DraftTradesExplorerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [urlHydrated, setUrlHydrated] = useState(false);

  useEffect(() => {
    setUrlHydrated(true);
  }, []);

  const liveQuery = searchParams?.toString() ?? '';
  const paramsString = useMemo(() => {
    if (!urlHydrated) return initialSearchString;
    return liveQuery.length > 0 ? liveQuery : initialSearchString;
  }, [urlHydrated, initialSearchString, liveQuery]);

  const params = useMemo(() => new URLSearchParams(paramsString), [paramsString]);
  const selectedClub = params.get('club') ?? '';
  const expandedTradeId = params.get('trade') ?? '';
  const q = params.get('q') ?? '';
  const selectedType = params.get('type') ?? '';

  const [queryInput, setQueryInput] = useState(q);
  const [activeTradeId, setActiveTradeId] = useState('');
  const { expandedDetail, detailError, loadingTradeId, prefetchTradeDetail } =
    useTradeDetailLoader(expandedTradeId);

  useEffect(() => {
    setQueryInput(q);
  }, [q]);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = updateSearchParam(
        params,
        'q',
        queryInput.trim().length > 0 ? queryInput.trim() : null
      );
      if (next.toString() !== params.toString()) {
        next.delete('trade');
        router.replace(`${pathname}?${next.toString()}`, { scroll: false });
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [params, pathname, queryInput, router]);

  const clubOptions = useMemo(() => buildClubOptions(trades), [trades]);
  const atTradeValueByTradeId = useMemo(
    () =>
      new Map(
        atTradeValueResponse?.items.map((item) => [item.tradeId, item.valuation] as const) ?? []
      ),
    [atTradeValueResponse]
  );
  const currentValueByTradeId = useMemo(
    () =>
      new Map(
        currentValueResponse?.items.map((item) => [item.tradeId, item.valuation] as const) ?? []
      ),
    [currentValueResponse]
  );
  const showPerTradeValuations = [
    ...atTradeValueByTradeId.values(),
    ...currentValueByTradeId.values(),
  ].some(isValueBearingSummary);
  const filteredTrades = useMemo(() => {
    // Keep in sync with `listDraftTradesByYear` (firestore.ts): trim/lowercase q only;
    // do not trim trade title/club strings so SSR trade list and client filter agree.
    const normalizedQuery = normalizeQuery(queryInput);
    return trades.filter((trade) => {
      const clubMatch = !selectedClub || trade.clubSlugs.includes(selectedClub);
      if (!clubMatch) return false;
      const typeMatch =
        !selectedType ||
        (selectedType === 'player' && trade.hasPlayers) ||
        (selectedType === 'pick' && trade.hasPicks) ||
        (selectedType === 'future_pick' && trade.hasFuturePicks);
      if (!typeMatch) return false;
      if (!normalizedQuery) return true;
      const titleMatch = trade.title.toLowerCase().includes(normalizedQuery);
      const clubMatchQuery = trade.clubNames.some((name) =>
        name.toLowerCase().includes(normalizedQuery)
      );
      return titleMatch || clubMatchQuery;
    });
  }, [queryInput, selectedClub, selectedType, trades]);

  const filteredSummary = useMemo(() => {
    const totals = filteredTrades.reduce(
      (acc, trade) => {
        acc.parties += trade.partyCount;
        acc.assets += trade.assetCount;
        return acc;
      },
      { parties: 0, assets: 0 }
    );
    return totals;
  }, [filteredTrades]);
  const filteredClubCount = useMemo(() => {
    const clubs = new Set<string>();
    for (const trade of filteredTrades) {
      trade.clubNames.forEach((clubName) => clubs.add(clubName));
    }
    return clubs.size;
  }, [filteredTrades]);

  const railNav = useMemo(() => {
    const index = filteredTrades.findIndex((trade) => trade.tradeId === expandedTradeId);
    return {
      index,
      prev: index > 0 ? (filteredTrades[index - 1] ?? null) : null,
      next:
        index >= 0 && index < filteredTrades.length - 1
          ? (filteredTrades[index + 1] ?? null)
          : null,
    };
  }, [expandedTradeId, filteredTrades]);

  const { railBodyRef } = useTradesExplorerMotion({
    expandedTradeId,
    activeTradeId,
    setActiveTradeId,
    filteredTrades,
  });

  function replaceParams(next: URLSearchParams) {
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  }

  const hasClearableFilters = Boolean(
    selectedClub || selectedType || q || expandedTradeId || queryInput.trim().length > 0
  );

  function clearFilters() {
    setQueryInput('');
    router.replace(`${pathname}?year=${String(year)}`, { scroll: false });
  }

  function setYear(nextYear: number) {
    const next = updateSearchParam(params, 'year', String(nextYear));
    next.delete('trade');
    replaceParams(next);
  }

  function setClub(nextClub: string) {
    const next = updateSearchParam(params, 'club', nextClub || null);
    next.delete('trade');
    replaceParams(next);
  }

  function setType(nextType: string) {
    const next = updateSearchParam(params, 'type', nextType || null);
    next.delete('trade');
    replaceParams(next);
  }

  function openTrade(tradeId: string) {
    const next = updateSearchParam(params, 'trade', tradeId);
    replaceParams(next);
  }

  function toggleExpanded(tradeId: string) {
    const next = updateSearchParam(params, 'trade', expandedTradeId === tradeId ? null : tradeId);
    replaceParams(next);
  }

  const currentYearIndex = yearOptions.indexOf(year);
  const newerYear = currentYearIndex > 0 ? yearOptions[currentYearIndex - 1] : null;
  const olderYear =
    currentYearIndex >= 0 && currentYearIndex < yearOptions.length - 1
      ? yearOptions[currentYearIndex + 1]
      : null;
  const exportParams = new URLSearchParams();
  exportParams.set('year', String(year));
  if (selectedClub) exportParams.set('club', selectedClub);
  if (q) exportParams.set('q', q);
  if (selectedType) exportParams.set('type', selectedType);
  const selectedClubLabel = selectedClub ? formatClubLabel(selectedClub, clubOptions) : '';
  const selectedTrade = expandedTradeId
    ? (filteredTrades.find((trade) => trade.tradeId === expandedTradeId) ?? null)
    : null;
  const selectedAtTradeValue = selectedTrade
    ? atTradeValueByTradeId.get(selectedTrade.tradeId)
    : undefined;
  const selectedCurrentValue = selectedTrade
    ? currentValueByTradeId.get(selectedTrade.tradeId)
    : undefined;
  const selectedStatlyValues =
    selectedAtTradeValue && selectedCurrentValue
      ? { atTrade: selectedAtTradeValue, current: selectedCurrentValue }
      : null;

  return {
    year,
    yearOptions,
    trades,
    atTradeValueResponse,
    currentValueResponse,
    queryInput,
    setQueryInput,
    activeTradeId,
    setActiveTradeId,
    pathname,
    params,
    selectedClub,
    expandedTradeId,
    q,
    selectedType,
    clubOptions,
    atTradeValueByTradeId,
    currentValueByTradeId,
    showPerTradeValuations,
    filteredTrades,
    filteredSummary,
    filteredClubCount,
    railNav,
    hasClearableFilters,
    newerYear,
    olderYear,
    exportParams,
    selectedClubLabel,
    selectedTrade,
    selectedStatlyValues,
    clearFilters,
    setYear,
    setClub,
    setType,
    openTrade,
    toggleExpanded,
    expandedDetail,
    detailError,
    loadingTradeId,
    prefetchTradeDetail,
    railBodyRef,
  };
}

export type DraftTradesExplorerState = ReturnType<typeof useDraftTradesExplorerState>;
