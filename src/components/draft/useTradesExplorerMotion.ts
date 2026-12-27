import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';

import { preferredScrollBehavior, prefersReducedMotion } from '@/lib/motionPreference';

import { isInteractiveTarget, type DraftTradeHeader } from './draftTradesExplorerHelpers';

/** Keyboard j/k movement, rail scroll reset and the open-panel reveal for the trade explorer. */
export function useTradesExplorerMotion({
  expandedTradeId,
  activeTradeId,
  setActiveTradeId,
  filteredTrades,
}: {
  expandedTradeId: string;
  activeTradeId: string;
  setActiveTradeId: Dispatch<SetStateAction<string>>;
  filteredTrades: DraftTradeHeader[];
}) {
  const railBodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!expandedTradeId) return;
    const node = railBodyRef.current;
    if (!node) return;
    node.scrollTo({ top: 0, behavior: 'auto' });
  }, [expandedTradeId]);

  useEffect(() => {
    if (filteredTrades.length === 0) {
      setActiveTradeId('');
      return;
    }
    if (!activeTradeId || !filteredTrades.some((trade) => trade.tradeId === activeTradeId)) {
      setActiveTradeId(filteredTrades[0].tradeId);
    }
  }, [activeTradeId, filteredTrades, setActiveTradeId]);

  useEffect(() => {
    function isTextInputTarget(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
    }

    function onKeydown(event: KeyboardEvent) {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        isTextInputTarget(event.target) ||
        isInteractiveTarget(event.target) ||
        filteredTrades.length === 0
      ) {
        return;
      }
      const currentIndex = filteredTrades.findIndex((trade) => trade.tradeId === activeTradeId);

      if (event.key === 'j' || event.key === 'k') {
        event.preventDefault();
        const delta = event.key === 'j' ? 1 : -1;
        const nextIndex = Math.max(0, Math.min(filteredTrades.length - 1, currentIndex + delta));
        const next = filteredTrades[nextIndex];
        if (next) {
          setActiveTradeId(next.tradeId);
          const prefersDesktop = window.matchMedia('(min-width: 1024px)').matches;
          const el = prefersDesktop
            ? (document.getElementById(`desktop-trade-row-${next.tradeId}`) ??
              document.getElementById(`mobile-trade-row-${next.tradeId}`))
            : (document.getElementById(`mobile-trade-row-${next.tradeId}`) ??
              document.getElementById(`desktop-trade-row-${next.tradeId}`));
          el?.scrollIntoView({ block: 'nearest', behavior: preferredScrollBehavior() });
        }
        return;
      }
    }

    window.addEventListener('keydown', onKeydown);
    return () => window.removeEventListener('keydown', onKeydown);
  }, [activeTradeId, filteredTrades, setActiveTradeId]);

  useEffect(() => {
    if (!expandedTradeId) return;

    let timer: number | null = null;
    const raf = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        const panel =
          document.getElementById(`trade-panel-${expandedTradeId}`) ??
          document.getElementById(`mobile-trade-panel-${expandedTradeId}`) ??
          document.getElementById(`desktop-trade-row-${expandedTradeId}`) ??
          document.getElementById(`mobile-trade-row-${expandedTradeId}`);
        if (panel && !prefersReducedMotion()) {
          panel.animate(
            [
              { opacity: 0, transform: 'translateY(6px)' },
              { opacity: 1, transform: 'translateY(0px)' },
            ],
            { duration: 190, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
          );
        }
        panel?.scrollIntoView({ behavior: preferredScrollBehavior(), block: 'nearest' });
        if (window.matchMedia('(min-width: 1024px)').matches) {
          document.getElementById('trade-detail-heading')?.focus({ preventScroll: true });
        }
      }, 80);
    });

    return () => {
      window.cancelAnimationFrame(raf);
      if (timer) window.clearTimeout(timer);
    };
  }, [expandedTradeId]);

  return { railBodyRef };
}
