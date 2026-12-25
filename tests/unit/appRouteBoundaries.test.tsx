import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

const { captureError, captureException } = vi.hoisted(() => ({
  captureError: vi.fn(),
  captureException: vi.fn(),
}));
vi.mock('@/lib/sentry-utils', () => ({ captureError, captureException }));
const navigation = vi.hoisted(() => ({ pathname: '/' }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => navigation.pathname,
}));

import AppRouteError from '@/app/(app)/error';
import AppNotFound from '@/app/(app)/not-found';
import AuthRouteError from '@/app/(auth)/error';
import PublicRouteError from '@/app/(public)/error';
import PublicNotFound from '@/app/(public)/not-found';
import TippingRouteError from '@/app/(tipping)/error';
import GlobalError from '@/app/global-error';
import NotFound, { metadata as notFoundMetadata } from '@/app/not-found';

describe('app route error boundary', () => {
  it('reports the error, keeps raw details hidden and retries by fetching the page again', () => {
    const retry = vi.fn();
    const error = Object.assign(new Error('db host 10.0.0.4 refused'), { digest: 'abc123' });

    render(<AppRouteError error={error} retry={retry} />);

    expect(captureError).toHaveBeenCalledWith(error, { boundary: 'app-route', digest: 'abc123' });
    expect(screen.getByRole('heading', { name: 'This page could not load' })).toBeInTheDocument();
    expect(screen.queryByText(/10\.0\.0\.4/)).not.toBeInTheDocument();
    expect(screen.getByText('Reference: abc123')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute(
      'href',
      '/dashboard'
    );
  });
});

describe.each([
  ['public', PublicRouteError, 'public-route', 'Go home', '/'],
  ['sign-in', AuthRouteError, 'auth-route', 'Go home', '/'],
  ['tipping', TippingRouteError, 'tipping-route', 'Go to tipping hub', '/tipping/hub'],
])('%s route error boundary', (_label, RouteError, boundary, linkName, href) => {
  it('keeps the group layout, reports the error, hides raw details and retries', () => {
    const retry = vi.fn();
    const error = Object.assign(new Error('upstream 10.0.0.9 timed out'), { digest: 'pub789' });

    render(<RouteError error={error} retry={retry} />);

    expect(captureError).toHaveBeenCalledWith(error, { boundary, digest: 'pub789' });
    expect(screen.getByRole('heading', { name: 'This page could not load' })).toBeInTheDocument();
    expect(screen.queryByText(/10\.0\.0\.9/)).not.toBeInTheDocument();
    expect(screen.getByText('Reference: pub789')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.getByRole('link', { name: linkName })).toHaveAttribute('href', href);
  });
});

describe('route error message', () => {
  it('is announced when a page fails after an in-page navigation, and says why', () => {
    const serverError = Object.assign(new Error('boom'), { digest: 'srv1' });
    render(<PublicRouteError error={serverError} retry={vi.fn()} />);

    const alert = screen.getByRole('alert');
    expect(within(alert).getByRole('heading', { name: 'This page could not load' })).toBeVisible();
    // A digest means the server failed, so the fault is ours.
    expect(alert).toHaveTextContent(/problem is on our side/u);
    // The buttons stay out of the announcement: it says what happened, the buttons follow.
    expect(within(alert).queryByRole('button')).not.toBeInTheDocument();
  });

  it('does not blame either side when the error has no server digest', () => {
    render(<PublicRouteError error={new Error('chunk failed')} retry={vi.fn()} />);

    expect(screen.getByRole('alert')).toHaveTextContent(/may be your connection/u);
  });
});

describe('in-app not-found page', () => {
  it('stays inside the app shell and sends managers to their dashboard', () => {
    render(<AppNotFound />);

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to dashboard' })).toHaveAttribute(
      'href',
      '/dashboard'
    );
  });
});

describe('public not-found page', () => {
  it('leaves the header and footer to the public layout it renders inside', () => {
    render(<PublicNotFound />);

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/');
    expect(screen.queryByRole('banner')).not.toBeInTheDocument();
    expect(screen.queryByRole('main')).not.toBeInTheDocument();
    expect(screen.queryByRole('contentinfo')).not.toBeInTheDocument();
  });
});

describe('global error page', () => {
  it('reports the error, uses a top-level heading and retries by fetching the page again', () => {
    const retry = vi.fn();
    const error = Object.assign(new Error('root layout failed'), { digest: 'def456' });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

    // global-error renders its own <html> and <body>; jsdom warns about nesting them in a div.
    render(<GlobalError error={error} retry={retry} />);

    expect(captureException).toHaveBeenCalledWith(error);
    expect(
      screen.getByRole('heading', { level: 1, name: 'Something went wrong' })
    ).toBeInTheDocument();
    expect(screen.queryByText(/root layout failed/)).not.toBeInTheDocument();
    expect(screen.getByText('Reference: def456')).toBeInTheDocument();
    // Reports go out only where a Sentry DSN is set, so the page does not promise one.
    expect(screen.queryByText(/notified/u)).not.toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(/problem is on our side/u);

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
    expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/');
    consoleError.mockRestore();
  });
});

describe('not-found page', () => {
  it('explains the missing page and links home', () => {
    render(<NotFound />);

    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByText('There is no page at this address.')).toBeInTheDocument();
    // The public site has no sign-in, so there is no page a visitor lacks access to.
    expect(screen.queryByText(/access/u)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/');
  });

  it('keeps the public header, navigation and footer, with no tab current', () => {
    navigation.pathname = '/afl/trades/no-such-trade';
    render(<NotFound />);

    expect(screen.getByRole('banner')).toBeInTheDocument();
    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
    const primary = screen.getByRole('navigation', { name: 'Primary' });
    for (const link of within(primary).getAllByRole('link')) {
      expect(link).not.toHaveAttribute('aria-current');
    }
  });

  it('titles the page the way the rest of the site does', () => {
    expect(notFoundMetadata.title).toBe('Page not found | Statly');
  });
});
