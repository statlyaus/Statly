import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { shouldSendPerformanceAnalytics } from '@/components/PerformanceMonitor';

const performanceMonitorSource = readFileSync(
  join(process.cwd(), 'src/components/PerformanceMonitor.tsx'),
  'utf8'
);
const performanceSource = readFileSync(join(process.cwd(), 'src/lib/performance.ts'), 'utf8');

describe('performance monitoring environment boundary', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('does not send analytics beacons during ordinary development', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('NEXT_PUBLIC_DISABLE_PERFORMANCE_ANALYTICS', 'false');
    vi.stubEnv('NEXT_PUBLIC_ENABLE_DEVELOPMENT_PERFORMANCE_ANALYTICS', 'false');

    expect(shouldSendPerformanceAnalytics()).toBe(false);
  });

  it('allows an explicit development trace session to send analytics beacons', () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('NEXT_PUBLIC_DISABLE_PERFORMANCE_ANALYTICS', 'false');
    vi.stubEnv('NEXT_PUBLIC_ENABLE_DEVELOPMENT_PERFORMANCE_ANALYTICS', 'true');

    expect(shouldSendPerformanceAnalytics()).toBe(true);
  });

  it('keeps production analytics enabled unless the kill switch is active', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_DISABLE_PERFORMANCE_ANALYTICS', 'false');

    expect(shouldSendPerformanceAnalytics()).toBe(true);

    vi.stubEnv('NEXT_PUBLIC_DISABLE_PERFORMANCE_ANALYTICS', 'true');
    expect(shouldSendPerformanceAnalytics()).toBe(false);
  });

  it('does not persist performance metrics in localStorage', () => {
    expect(performanceSource).not.toContain('localStorage');
    expect(performanceMonitorSource).not.toContain('localStorage');
    expect(performanceMonitorSource).not.toContain('enableLocalStorage');
  });

  it('loads no third-party analytics: the privacy policy says there is none', () => {
    const analyticsTag =
      /google-?tag-?manager|google-?analytics|\bgtag\b|firebase\/?analytics|@next\/third-parties|@vercel\/analytics|cloudflareinsights|plausible\.io|posthog|hotjar|clarity\.ms|connect\.facebook\.net/i;
    const loaders = globSync(['src/**/*.{ts,tsx}', 'config/*.mjs'], {
      cwd: process.cwd(),
      exclude: ['**/*.test.*'],
    }).filter((file) => analyticsTag.test(readFileSync(join(process.cwd(), file), 'utf8')));

    expect(loaders).toEqual([]);
  });
});
