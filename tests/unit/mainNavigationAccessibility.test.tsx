import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  user: null as { uid: string; email: string; displayName: null } | null,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user, logout: vi.fn(), loading: false }),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/leagues/league-1/roster',
}));

vi.mock('@/components/players/PlayerSearch', () => ({ default: () => null }));
vi.mock('@/components/navigation/LeagueSwitcher', () => ({ default: () => null }));

import MainNavigation from '@/components/navigation/MainNavigation';

const signedInUser = { uid: 'user-1', email: 'manager@example.com', displayName: null };

describe('MainNavigation accessibility', () => {
  beforeAll(() => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
  });

  beforeEach(() => {
    mocks.user = signedInUser;
  });

  it('exposes the account menu as a keyboard-navigable ARIA menu with a separator before Sign out', async () => {
    const user = userEvent.setup();
    render(<MainNavigation />);

    const accountButton = screen.getByRole('button', {
      name: 'Account menu (manager@example.com)',
    });
    expect(accountButton).toHaveAttribute('aria-haspopup', 'menu');
    expect(accountButton).toHaveAttribute('aria-expanded', 'false');

    await user.click(accountButton);

    expect(accountButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem')).toHaveLength(4);
    expect(screen.getByRole('separator')).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Dashboard' })).toBeInTheDocument();
    const accountSettingsItem = screen.getByRole('menuitem', { name: 'Account settings' });
    expect(accountSettingsItem).toBeInTheDocument();
    expect(accountSettingsItem).toHaveAttribute('href', '/account');
    expect(screen.getByRole('menuitem', { name: 'Help' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).toBeNull();
    expect(accountButton).toHaveFocus();
  });

  it('does not yank focus to the account menu when Escape is pressed while it is closed', async () => {
    const user = userEvent.setup();
    render(
      <>
        <MainNavigation />
        <button type="button">Outside control</button>
      </>
    );

    const outsideButton = screen.getByRole('button', { name: 'Outside control' });
    outsideButton.focus();
    expect(outsideButton).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(outsideButton).toHaveFocus();
  });

  it('opens the Tools menu without a redundant title block', async () => {
    const user = userEvent.setup();
    render(<MainNavigation />);

    const toolsButton = screen.getByRole('button', { name: 'Tools' });
    expect(toolsButton).toHaveAttribute('aria-haspopup', 'menu');

    await user.click(toolsButton);

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.queryByText('Secondary analysis and league utilities')).not.toBeInTheDocument();
    expect(screen.getAllByRole('menuitem').length).toBeGreaterThan(0);
  });

  // Player search and the league switcher now sit in the bar from lg (1024px) up, so the
  // mobile menu toggle stays hidden from lg for signed-in managers as well as visitors.
  it('hides the menu toggle from lg for signed-in managers once search and leagues are in the bar', () => {
    render(<MainNavigation />);

    const toggle = screen.getByRole('button', { name: 'Open navigation' });
    expect(toggle.className).toContain('lg:hidden');
    expect(toggle.className).not.toContain('2xl:hidden');
  });

  it('links to /account from the mobile account section', async () => {
    const user = userEvent.setup();
    render(<MainNavigation />);

    await user.click(screen.getByRole('button', { name: 'Open navigation' }));

    const accountLink = screen.getByRole('link', { name: 'Account settings' });
    expect(accountLink).toHaveAttribute('href', '/account');
  });

  it('hides the menu toggle from lg for visitors, whose bar already has every link', () => {
    mocks.user = null;
    render(<MainNavigation />);

    expect(screen.getByRole('button', { name: 'Open navigation' }).className).toContain(
      'lg:hidden'
    );
  });
});
