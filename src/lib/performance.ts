'use client';

import { onCLS, onFCP, onINP, onLCP, onTTFB } from 'web-vitals';

interface PerformanceMetric {
  name: string;
  value: number;
  rating: 'good' | 'needs-improvement' | 'poor';
  delta: number;
  id: string;
  // Omitted when the browser reports none; the ingestion route accepts only the library's own values.
  navigationType?: string;
}

const WEB_VITAL_METRIC_NAMES = new Set(['CLS', 'FCP', 'INP', 'LCP', 'TTFB']);

export function isWebVitalMetricName(name: string): boolean {
  return WEB_VITAL_METRIC_NAMES.has(name);
}

interface PerformanceConfig {
  enableAnalytics?: boolean;
  enableConsoleLogging?: boolean;
  sampleRate?: number;
}

function generateSessionId(): string {
  const random = crypto.getRandomValues(new Uint8Array(6));
  return `perf_${Date.now()}_${Array.from(random, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

let initialized = false;

export function initializePerformanceMonitoring(config: PerformanceConfig = {}): void {
  if (typeof window === 'undefined' || initialized) {
    return;
  }

  initialized = true;
  const resolvedConfig = {
    enableAnalytics: true,
    enableConsoleLogging: process.env.NODE_ENV === 'development',
    sampleRate: 1.0,
    ...config,
  };

  if (Math.random() >= resolvedConfig.sampleRate) {
    return;
  }

  const sessionId = generateSessionId();

  const handleMetric = (metric: {
    name: string;
    value: number;
    rating: 'good' | 'needs-improvement' | 'poor';
    delta: number;
    id: string;
    navigationType?: string;
  }): void => {
    const performanceMetric: PerformanceMetric = {
      name: metric.name,
      value: metric.value,
      rating: metric.rating,
      delta: metric.delta,
      id: metric.id,
      navigationType: metric.navigationType,
    };

    if (resolvedConfig.enableConsoleLogging) {
      console.log(`[Performance] ${metric.name}:`, performanceMetric);
    }

    if (resolvedConfig.enableAnalytics && isWebVitalMetricName(performanceMetric.name)) {
      void fetch('/api/analytics/performance', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          ...performanceMetric,
          sessionId,
          timestamp: Date.now(),
          url: `${window.location.origin}${window.location.pathname}`,
          userAgent: navigator.userAgent,
        }),
      }).catch((error) => {
        if (resolvedConfig.enableConsoleLogging) {
          console.warn('Failed to send performance metric to analytics:', error);
        }
      });
    }
  };

  onCLS(handleMetric);
  onFCP(handleMetric);
  onINP(handleMetric);
  onLCP(handleMetric);
  onTTFB(handleMetric);
}
