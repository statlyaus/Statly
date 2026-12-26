'use client';

import { useEffect, useRef, useState } from 'react';

// Hook for managing focus trap
export function useFocusTrap<T extends HTMLElement = HTMLElement>(isActive: boolean = true) {
  const containerRef = useRef<T>(null);

  useEffect(() => {
    if (!isActive || !containerRef.current) return;

    const container = containerRef.current;
    const previouslyFocusedElement =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const isInsideClosedDetails = (element: HTMLElement): boolean => {
      let current: HTMLElement | null = element;
      while (current && current !== container) {
        const parentEl: HTMLElement | null = current.parentElement;
        if (
          parentEl instanceof HTMLDetailsElement &&
          !parentEl.open &&
          !(current.tagName === 'SUMMARY' && parentEl.querySelector('summary') === current)
        ) {
          return true;
        }
        current = parentEl;
      }
      return false;
    };

    // Read the focusable elements on every Tab: live content (a pick feed or disclosure) changes while open.
    const getFocusableElements = () =>
      Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), details > summary:first-of-type, [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => !isInsideClosedDetails(element));

    function handleTabKey(e: KeyboardEvent) {
      if (e.key !== 'Tab') return;
      const focusableElements = getFocusableElements();
      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      if (e.shiftKey) {
        if (document.activeElement === firstElement) {
          lastElement?.focus();
          e.preventDefault();
        }
      } else {
        if (document.activeElement === lastElement) {
          firstElement?.focus();
          e.preventDefault();
        }
      }
    }

    container.addEventListener('keydown', handleTabKey);
    // A dialog can name its first focus with `data-autofocus` (a destructive confirm opens on
    // Cancel); otherwise the first focusable element takes it.
    (
      container.querySelector<HTMLElement>('[data-autofocus]:not(:disabled)') ??
      getFocusableElements()[0]
    )?.focus();

    return () => {
      container.removeEventListener('keydown', handleTabKey);
      if (previouslyFocusedElement?.isConnected) {
        previouslyFocusedElement.focus();
      }
    };
  }, [isActive]);

  return containerRef;
}

// Hook for managing reduced motion preferences
export function useReducedMotion() {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mediaQuery.matches);

    const handleChange = (e: MediaQueryListEvent) => {
      setPrefersReducedMotion(e.matches);
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  return prefersReducedMotion;
}

// Hook for managing escape key
export function useEscapeKey(callback: () => void, isActive: boolean = true) {
  useEffect(() => {
    if (!isActive) return;

    function handleEscape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        callback();
      }
    }

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [callback, isActive]);
}
