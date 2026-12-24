import '@testing-library/jest-dom/vitest';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const navigation = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({ usePathname: () => navigation.pathname }));

import { ProductHeaderBrand } from '@/components/navigation/ProductHeaderBrand';
import { PublicHeaderBrand } from '@/components/navigation/PublicHeaderBrand';

let report: ((isIntersecting: boolean) => void) | null = null;
const disconnect = vi.fn();

beforeEach(() => {
  report = null;
  disconnect.mockClear();
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
        report = (isIntersecting) => act(() => callback([{ isIntersecting }]));
      }
      observe() {}
      disconnect = disconnect;
    }
  );
});
afterEach(() => vi.unstubAllGlobals());

const page = (withMasthead: boolean) => (
  <>
    <PublicHeaderBrand />
    {withMasthead ? <p data-masthead-wordmark="">statly</p> : null}
  </>
);
const state = () =>
  screen
    .getByRole('link', { name: 'Statly home', hidden: true })
    .closest('[data-brand]')
    ?.getAttribute('data-brand');

describe('PublicHeaderBrand', () => {
  it.each(['/', '/afl'])('keeps the logo away on %s until the wordmark scrolls off', (pathname) => {
    navigation.pathname = pathname;
    render(page(true));
    expect(state()).toBe('hidden');

    report?.(false);
    expect(state()).toBe('revealed');

    report?.(true);
    expect(state()).toBe('hidden');
  });

  it('always shows the logo on a page with no masthead', () => {
    navigation.pathname = '/afl/trades';
    render(page(false));
    expect(state()).toBe('fixed');
    expect(report).toBeNull();
  });

  // The error page can stand in for a masthead page. Its logo keeps its own row: only a logo that
  // arrives on scroll may overlap the page.
  it('shows the logo as on any other page when the masthead is missing', () => {
    navigation.pathname = '/';
    render(page(false));
    expect(state()).toBe('fixed');
  });

  it('starts hidden again on the next masthead page', () => {
    navigation.pathname = '/';
    const { rerender } = render(page(true));
    report?.(false);
    expect(state()).toBe('revealed');

    navigation.pathname = '/afl';
    rerender(page(true));
    expect(state()).toBe('hidden');
    expect(disconnect).toHaveBeenCalledOnce();
  });
});

describe('ProductHeaderBrand', () => {
  it.each(['Fantasy', 'Tipping'] as const)(
    'keeps the %s logo away until the wordmark scrolls off',
    (product) => {
      render(
        <>
          <ProductHeaderBrand href="/" product={product} />
          <p data-masthead-wordmark="">statly</p>
        </>
      );
      const logo = () =>
        screen
          .getByRole('link', { name: `Statly ${product} home`, hidden: true })
          .closest('[data-brand]');
      expect(logo()).toHaveAttribute('data-brand', 'hidden');

      report?.(false);
      expect(logo()).toHaveAttribute('data-brand', 'revealed');

      report?.(true);
      expect(logo()).toHaveAttribute('data-brand', 'hidden');
    }
  );
});
