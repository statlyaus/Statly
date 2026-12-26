'use client';

import { useEffect } from 'react';

interface PerformanceMonitorProps {
  enableAnalytics?: boolean;
  enableConsoleLogging?: boolean;
  sampleRate?: number;
}

export function shouldSendPerformanceAnalytics(): boolean {
  if (process.env.NEXT_PUBLIC_DISABLE_PERFORMANCE_ANALYTICS === 'true') return false;

  return (
    process.env.NODE_ENV === 'production' ||
    process.env.NEXT_PUBLIC_ENABLE_DEVELOPMENT_PERFORMANCE_ANALYTICS === 'true'
  );
}

export function PerformanceMonitor({
  enableAnalytics = shouldSendPerformanceAnalytics(),
  enableConsoleLogging = process.env.NODE_ENV === 'development',
  sampleRate = 1.0,
}: PerformanceMonitorProps) {
  useEffect(() => {
    // Loaded after the page is interactive. The browser keeps the earlier paint and shift entries,
    // so starting late loses no measurement.
    void import('@/lib/performance')
      .then(({ initializePerformanceMonitoring }) =>
        initializePerformanceMonitoring({
          enableAnalytics,
          enableConsoleLogging,
          enableLocalStorage: false,
          sampleRate,
        })
      )
      .catch(() => undefined);
  }, [enableAnalytics, enableConsoleLogging, sampleRate]);

  // This component doesn't render anything
  return null;
}

export default PerformanceMonitor;
