'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useFocusTrap } from '@/hooks/useAccessibility';

export function useSocialWidgetModal({
  isOpen,
  minimize,
  refreshUnread,
}: {
  isOpen: boolean;
  minimize: () => void;
  refreshUnread: () => Promise<void>;
}) {
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const minimizeButtonRef = useRef<HTMLButtonElement | null>(null);
  const lastPanelFocusRef = useRef<HTMLElement | null>(null);
  const wasOpenRef = useRef(false);

  const isMobileModal = isOpen && isMobileViewport;
  const panelRef = useFocusTrap<HTMLElement>(isMobileModal);

  const handleMinimize = useCallback(() => {
    const activeElement =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (activeElement && panelRef.current?.contains(activeElement)) {
      // A team symbol is a link only for a pointer: coming back to it would read out nothing.
      lastPanelFocusRef.current = activeElement.closest('a[aria-hidden="true"]')
        ? null
        : activeElement;
    }
    minimize();
  }, [minimize, panelRef]);

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    let refreshTimeout: number | undefined;
    if (isOpen && !wasOpen) {
      window.requestAnimationFrame(() => {
        const priorPanelFocus = lastPanelFocusRef.current;
        if (priorPanelFocus?.isConnected && panelRef.current?.contains(priorPanelFocus)) {
          priorPanelFocus.focus();
        } else {
          minimizeButtonRef.current?.focus();
        }
      });
      refreshTimeout = window.setTimeout(() => void refreshUnread(), 400);
    } else if (!isOpen && wasOpen) {
      window.requestAnimationFrame(() => launcherRef.current?.focus());
    }
    wasOpenRef.current = isOpen;
    return () => {
      if (refreshTimeout !== undefined) window.clearTimeout(refreshTimeout);
    };
  }, [isOpen, panelRef, refreshUnread]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mediaQuery = window.matchMedia('(max-width: 639px)');
    const syncViewport = () => setIsMobileViewport(mediaQuery.matches);
    syncViewport();
    mediaQuery.addEventListener('change', syncViewport);
    return () => mediaQuery.removeEventListener('change', syncViewport);
  }, []);

  useEffect(() => {
    if (!isMobileModal) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isMobileModal]);

  // On a phone the chat covers the page a link in it opens, so it makes way.
  useEffect(() => {
    if (!isMobileModal) return;
    const closeForLink = (event: MouseEvent) => {
      // These open a new tab and leave this page as it is.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!link || !panelRef.current?.contains(link)) return;
      if (link.getAttribute('href')?.startsWith('/') && link.getAttribute('target') !== '_blank') {
        handleMinimize();
      }
    };
    document.addEventListener('click', closeForLink);
    return () => document.removeEventListener('click', closeForLink);
  }, [handleMinimize, isMobileModal, panelRef]);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const openModal = document.querySelector(
        'dialog[open], [role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'
      );
      if (openModal && openModal !== panelRef.current) return;
      handleMinimize();
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [handleMinimize, isOpen, panelRef]);

  return {
    isMobileModal,
    panelRef,
    launcherRef,
    minimizeButtonRef,
    handleMinimize,
  };
}
