import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const route = vi.hoisted(() => ({ pathname: '/afl/trades', search: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => route.pathname,
  useSearchParams: () => new URLSearchParams(route.search),
}));

import { NavigationProgress } from '@/components/navigation/NavigationProgress';

/**
 * A public page takes up to a second to arrive after a tap, and the public pages have no loading
 * screen (#1598). The bar under the header shows that the tap worked (Apple HIG, "Loading": show
 * something as soon as possible), but only once a page is slow enough to notice.
 */
function Page({ links }: { links: React.ReactNode }) {
  return (
    <>
      <NavigationProgress />
      {links}
    </>
  );
}

const bar = () => document.querySelector('[data-navigation-progress]');

beforeEach(() => {
  vi.useFakeTimers();
  route.pathname = '/afl/trades';
  route.search = '';
  window.history.replaceState(null, '', '/afl/trades');
  // jsdom cannot open pages; the bar's own listener runs first, in the capture phase.
  document.addEventListener('click', preventNavigation);
});
afterEach(() => {
  document.removeEventListener('click', preventNavigation);
  vi.useRealTimers();
});

function preventNavigation(event: MouseEvent) {
  event.preventDefault();
}

describe('navigation progress bar', () => {
  it('appears when a page is slow to arrive and goes once it lands', () => {
    const { rerender } = render(<Page links={<a href="/afl/trades/method">Method</a>} />);

    fireEvent.click(screen.getByRole('link', { name: 'Method' }));
    expect(bar()).toBeNull();
    act(() => vi.advanceTimersByTime(200));
    expect(bar()).not.toBeNull();
    expect(bar()).toHaveAttribute('aria-hidden', 'true');

    route.pathname = '/afl/trades/method';
    rerender(<Page links={<a href="/afl/trades/method">Method</a>} />);
    expect(bar()).toBeNull();
  });

  it('never shows for a page that lands at once', () => {
    const { rerender } = render(<Page links={<a href="/afl/trades/method">Method</a>} />);

    fireEvent.click(screen.getByRole('link', { name: 'Method' }));
    route.pathname = '/afl/trades/method';
    rerender(<Page links={<a href="/afl/trades/method">Method</a>} />);
    act(() => vi.advanceTimersByTime(1000));
    expect(bar()).toBeNull();
  });

  it('counts a change of query as a new page', () => {
    const { rerender } = render(<Page links={<a href="/afl/trades?trade=t1">Trade</a>} />);

    fireEvent.click(screen.getByRole('link', { name: 'Trade' }));
    act(() => vi.advanceTimersByTime(200));
    expect(bar()).not.toBeNull();

    route.search = 'trade=t1';
    rerender(<Page links={<a href="/afl/trades?trade=t1">Trade</a>} />);
    expect(bar()).toBeNull();
  });

  it('stops on its own if the page never comes, rather than looking stalled forever', () => {
    render(<Page links={<a href="/afl/trades/method">Method</a>} />);

    fireEvent.click(screen.getByRole('link', { name: 'Method' }));
    act(() => vi.advanceTimersByTime(200));
    expect(bar()).not.toBeNull();
    act(() => vi.advanceTimersByTime(15_000));
    expect(bar()).toBeNull();
  });

  it('stops when the visitor goes Back instead of waiting', () => {
    render(<Page links={<a href="/afl/trades/method">Method</a>} />);

    fireEvent.click(screen.getByRole('link', { name: 'Method' }));
    act(() => vi.advanceTimersByTime(200));
    expect(bar()).not.toBeNull();
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(bar()).toBeNull();
  });

  it.each([
    ['the same page', <a href="/afl/trades">Same</a>, {}],
    ['a place on this page', <a href="#results">Same</a>, {}],
    ['another site', <a href="https://example.com/">Same</a>, {}],
    ['a download', <a href="/api/draft-trades/export?year=2024">Same</a>, {}],
    [
      'a new tab',
      <a href="/afl/trades/method" target="_blank">
        Same
      </a>,
      {},
    ],
    ['a modified click', <a href="/afl/trades/method">Same</a>, { metaKey: true }],
  ])('stays hidden for a link to %s', (_label, link, modifiers) => {
    render(<Page links={link} />);

    fireEvent.click(screen.getByText('Same'), modifiers);
    act(() => vi.advanceTimersByTime(1000));
    expect(bar()).toBeNull();
  });
});
