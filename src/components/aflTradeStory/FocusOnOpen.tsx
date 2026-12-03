'use client';

import { useEffect, useRef } from 'react';

/**
 * Below 1024px, opening a trade from the list hides the list and the row you pressed, which leaves
 * focus on nothing, so a keyboard or screen-reader user starts again at the top of the page (UI
 * audit, 2026-12-03). When the open trade changes, this moves focus to its heading instead. A page
 * that loads with a trade already open keeps the browser's own starting point. From 1024px the list
 * stays beside the trade, so focus stays where it is.
 */
export function FocusOnOpen({ openId, targetId }: { openId: string | null; targetId: string }) {
  // Starts at the trade the page loaded with, so only a later change moves focus (and React's
  // development double run of effects sees no change).
  const shown = useRef(openId);
  useEffect(() => {
    if (openId === shown.current) return;
    shown.current = openId;
    if (openId === null) return;
    // No media queries to ask (an old browser, a test DOM): leave focus alone.
    if (window.matchMedia?.('(min-width: 1024px)').matches !== false) return;
    const now = document.activeElement;
    if (now && now !== document.body && now.checkVisibility?.() !== false) return;
    const target = document.getElementById(targetId);
    if (!target) return;
    target.tabIndex = -1;
    target.focus();
  }, [openId, targetId]);
  return null;
}
