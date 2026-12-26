import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DraftPlayer } from '@/types/draft';
import {
  FALLBACK_TABLE_VIEWPORT_HEIGHT,
  FALLBACK_VIRTUALIZED_ROW_HEIGHT,
  VIRTUALIZED_ROW_OVERSCAN,
  VIRTUALIZED_ROW_THRESHOLD,
  type VisibleRowRange,
} from './playerGridLayout';

/**
 * Row windowing for long player lists: past the threshold only the rows near the viewport render,
 * with spacer rows standing in for the rest.
 */
export function usePlayerGridWindow(players: DraftPlayer[], visibleCategoryCount: number) {
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(FALLBACK_TABLE_VIEWPORT_HEIGHT);
  const [virtualizedRowHeight, setVirtualizedRowHeight] = useState(FALLBACK_VIRTUALIZED_ROW_HEIGHT);
  const rowRefs = useRef<Array<HTMLTableRowElement | null>>([]);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const pendingScrollTopRef = useRef(0);
  const scrollFrameRef = useRef<number | null>(null);

  const shouldWindowRows = players.length > VIRTUALIZED_ROW_THRESHOLD;
  const visibleRange = useMemo<VisibleRowRange>(() => {
    if (!shouldWindowRows) {
      return {
        start: 0,
        end: players.length,
        topSpacerHeight: 0,
        bottomSpacerHeight: 0,
      };
    }

    const firstVisibleRow = Math.floor(scrollTop / virtualizedRowHeight);
    const start = Math.max(0, firstVisibleRow - VIRTUALIZED_ROW_OVERSCAN);
    const visibleRowCount =
      Math.ceil(viewportHeight / virtualizedRowHeight) + VIRTUALIZED_ROW_OVERSCAN * 2;
    const end = Math.min(players.length, start + visibleRowCount);

    return {
      start,
      end,
      topSpacerHeight: start * virtualizedRowHeight,
      bottomSpacerHeight: (players.length - end) * virtualizedRowHeight,
    };
  }, [players.length, scrollTop, shouldWindowRows, viewportHeight, virtualizedRowHeight]);
  const visiblePlayers = useMemo(
    () => players.slice(visibleRange.start, visibleRange.end),
    [players, visibleRange.end, visibleRange.start]
  );

  const registerRow = useCallback((index: number, element: HTMLTableRowElement | null) => {
    rowRefs.current[index] = element;
  }, []);

  const handleScrollTopChange = useCallback((nextScrollTop: number) => {
    pendingScrollTopRef.current = nextScrollTop;
    if (scrollFrameRef.current !== null) return;

    scrollFrameRef.current = window.requestAnimationFrame(() => {
      scrollFrameRef.current = null;
      setScrollTop(pendingScrollTopRef.current);
    });
  }, []);

  useEffect(
    () => () => {
      if (scrollFrameRef.current !== null) {
        window.cancelAnimationFrame(scrollFrameRef.current);
      }
    },
    []
  );

  useEffect(() => {
    if (!shouldWindowRows) return;

    const scrollContainer = scrollContainerRef.current;
    if (!scrollContainer) return;

    const updateViewportHeight = () => {
      if (scrollContainer.clientHeight > 0) {
        setViewportHeight(scrollContainer.clientHeight);
      }
    };

    updateViewportHeight();
    if (typeof ResizeObserver === 'undefined') return;

    const resizeObserver = new ResizeObserver(updateViewportHeight);
    resizeObserver.observe(scrollContainer);

    return () => resizeObserver.disconnect();
  }, [shouldWindowRows]);

  useEffect(() => {
    if (!shouldWindowRows) return;

    const measuredHeights = rowRefs.current
      .map((row) => row?.getBoundingClientRect().height ?? 0)
      .filter((height) => height > 0);
    if (measuredHeights.length === 0) return;

    const measuredAverage =
      measuredHeights.reduce((total, height) => total + height, 0) / measuredHeights.length;
    setVirtualizedRowHeight((currentHeight) =>
      Math.abs(currentHeight - measuredAverage) > 0.5 ? measuredAverage : currentHeight
    );
  }, [shouldWindowRows, visibleCategoryCount]);

  /** Back to the top after the search, filter or sort changes. */
  const resetScroll = useCallback(() => {
    if (scrollFrameRef.current !== null) {
      window.cancelAnimationFrame(scrollFrameRef.current);
      scrollFrameRef.current = null;
    }
    // rowRefs stay: a memoized row that stays on screen does not register itself again.
    pendingScrollTopRef.current = 0;
    setScrollTop(0);
    scrollContainerRef.current?.scrollTo?.({ top: 0, behavior: 'auto' });
  }, []);

  return {
    rowRefs,
    scrollContainerRef,
    shouldWindowRows,
    visibleRange,
    visiblePlayers,
    viewportHeight,
    virtualizedRowHeight,
    registerRow,
    handleScrollTopChange,
    resetScroll,
  };
}
