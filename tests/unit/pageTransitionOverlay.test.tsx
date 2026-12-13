import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const route = vi.hoisted(() => ({ pathname: '/dashboard', search: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(route.search),
}));

import {
  computeWavePath,
  GIVE_UP_AFTER_MS,
  loadingLabelForPathname,
  PageTransitionOverlay,
  SHOW_AFTER_MS,
  WAVE_DURATION_MS,
} from '@/components/navigation/PageTransitionOverlay';

function Harness({ links }: { links: React.ReactNode }) {
  return (
    <>
      <PageTransitionOverlay />
      {links}
    </>
  );
}

const overlay = () => document.querySelector('[data-page-transition-overlay]');

function mockReducedMotion(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function preventNavigation(event: MouseEvent) {
  event.preventDefault();
}

beforeEach(() => {
  vi.useFakeTimers();
  mockReducedMotion(false);
  route.pathname = '/dashboard';
  route.search = '';
  window.history.replaceState(null, '', '/dashboard');
  document.addEventListener('click', preventNavigation);
});

afterEach(() => {
  document.removeEventListener('click', preventNavigation);
  vi.useRealTimers();
});

describe('page transition overlay', () => {
  it('stays hidden on fast and typical (<650ms) route changes', () => {
    const { rerender } = render(<Harness links={<a href="/rankings">Rankings</a>} />);

    fireEvent.click(screen.getByRole('link', { name: 'Rankings' }));
    act(() => vi.advanceTimersByTime(450));
    expect(overlay()).toBeNull();

    route.pathname = '/rankings';
    rerender(<Harness links={<a href="/rankings">Rankings</a>} />);
    act(() => vi.advanceTimersByTime(1000));
    expect(overlay()).toBeNull();
  });

  it('sweeps in on longer (>=650ms) route changes with Sherrin status text and exits once landed', () => {
    const { rerender } = render(<Harness links={<a href="/rankings">Rankings</a>} />);

    fireEvent.click(screen.getByRole('link', { name: 'Rankings' }));
    expect(overlay()).toBeNull();

    act(() => vi.advanceTimersByTime(SHOW_AFTER_MS + 10));
    expect(overlay()).not.toBeNull();
    expect(overlay()).toHaveClass('ground-cobalt');
    expect(screen.getByRole('status')).toHaveTextContent('Loading rankings…');

    act(() => vi.advanceTimersByTime(WAVE_DURATION_MS + 50));
    expect(overlay()).toHaveAttribute('data-phase', 'holding');

    route.pathname = '/rankings';
    rerender(<Harness links={<a href="/rankings">Rankings</a>} />);
    expect(overlay()).toHaveAttribute('data-phase', 'exiting');

    act(() => vi.advanceTimersByTime(WAVE_DURATION_MS + 50));
    expect(overlay()).toBeNull();
  });

  it('uses flat cobalt cover without wave morph under prefers-reduced-motion', () => {
    mockReducedMotion(true);
    const { rerender } = render(<Harness links={<a href="/leagues/123">League</a>} />);

    fireEvent.click(screen.getByRole('link', { name: 'League' }));
    act(() => vi.advanceTimersByTime(SHOW_AFTER_MS + 10));
    expect(overlay()).toHaveAttribute('data-phase', 'holding');
    expect(screen.getByRole('status')).toHaveTextContent('Loading league…');

    route.pathname = '/leagues/123';
    rerender(<Harness links={<a href="/leagues/123">League</a>} />);
    expect(overlay()).toBeNull();
  });

  it('clears on popstate and safety timeout so it never stalls', () => {
    render(<Harness links={<a href="/afl/trades">Trades</a>} />);

    fireEvent.click(screen.getByRole('link', { name: 'Trades' }));
    act(() => vi.advanceTimersByTime(SHOW_AFTER_MS + 10));
    expect(overlay()).not.toBeNull();

    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(overlay()).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Trades' }));
    act(() => vi.advanceTimersByTime(SHOW_AFTER_MS + 10));
    expect(overlay()).not.toBeNull();

    act(() => vi.advanceTimersByTime(GIVE_UP_AFTER_MS + WAVE_DURATION_MS + 100));
    expect(overlay()).toBeNull();
  });

  it.each([
    ['same pathname with query filter', { href: '/dashboard?tab=waivers' }, {}],
    ['same pathname hash jump', { href: '#summary' }, {}],
    ['external link', { href: 'https://example.com/' }, {}],
    ['API download', { href: '/api/export' }, {}],
    ['new tab', { href: '/rankings', target: '_blank' }, {}],
    ['modified click', { href: '/rankings' }, { metaKey: true }],
  ])('stays hidden for %s', (_label, link, modifiers) => {
    render(<Harness links={<a {...link}>Target</a>} />);

    fireEvent.click(screen.getByText('Target'), modifiers);
    act(() => vi.advanceTimersByTime(1000));
    expect(overlay()).toBeNull();
  });

  it('formats contextual labels and valid SVG wave paths', () => {
    expect(loadingLabelForPathname('/dashboard')).toBe('Loading your dashboard…');
    expect(loadingLabelForPathname('/leagues/abc')).toBe('Loading league…');
    expect(loadingLabelForPathname('/afl/trades/123')).toBe('Loading trades…');
    expect(loadingLabelForPathname('/unknown')).toBe('Loading the page…');

    expect(computeWavePath('in', 0)).toMatch(/^M 0 100\.00 Q 50 100\.00 100 100\.00/);
    expect(computeWavePath('in', 1)).toMatch(/^M 0 0\.00 Q 50 0\.00 100 0\.00/);
    expect(computeWavePath('out', 0)).toMatch(/^M 0 0 L 100 0 L 100 100\.00/);
    expect(computeWavePath('out', 1)).toMatch(/^M 0 0 L 100 0 L 100 0\.00/);
  });
});
