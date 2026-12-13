'use client';

import { useEffect, useState } from 'react';

export interface VisualViewportMetrics {
  height: number | null;
  offsetTop: number;
  bottomInset: number;
}

const DEFAULT_METRICS: VisualViewportMetrics = {
  height: null,
  offsetTop: 0,
  bottomInset: 0,
};

/**
 * Tracks window.visualViewport while `enabled` is true so fixed mobile sheets and modals stay
 * above the onscreen keyboard on browsers where 100dvh does not shrink.
 */
export function useVisualViewport(enabled: boolean): VisualViewportMetrics {
  const [metrics, setMetrics] = useState<VisualViewportMetrics>(DEFAULT_METRICS);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined' || !window.visualViewport) {
      setMetrics(DEFAULT_METRICS);
      return;
    }

    const viewport = window.visualViewport;

    const update = () => {
      const height = Math.round(viewport.height);
      const offsetTop = Math.max(0, Math.round(viewport.offsetTop));
      const bottomInset = Math.max(0, Math.round(window.innerHeight - height - offsetTop));
      setMetrics((current) =>
        current.height === height &&
        current.offsetTop === offsetTop &&
        current.bottomInset === bottomInset
          ? current
          : { height, offsetTop, bottomInset }
      );
    };

    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [enabled]);

  return metrics;
}
