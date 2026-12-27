import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  user: null as { uid: string; email: string; displayName: null } | null,
  pathname: '',
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user, logout: vi.fn(), loading: false }),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
}));

vi.mock('@/components/players/PlayerSearch', () => ({ default: () => null }));
vi.mock('@/components/navigation/LeagueSwitcher', () => ({ default: () => null }));

import MainNavigation from '@/components/navigation/MainNavigation';
import { focusInset } from '@/components/ui/controlStyles';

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
    mocks.pathname = '/leagues/league-1/roster';
  });

  it('exposes the account menu as a keyboard-navigable ARIA menu with a separator before Sign out', async () => {
    const user = userEvent.setup();
    render(<MainNavigation />);

    const accountButton = await screen.findByRole('button', {
      name: 'Account menu (manager@example.com)',
    });
    expect(accountButton).toHaveAttribute('aria-haspopup', 'menu');
    expect(accountButton).toHaveAttribute('aria-expanded', 'false');

    await user.click(accountButton);

    expect(accountButton).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem')).toHaveLength(7);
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

  // Search, the league switcher and every link fit side by side from xl (1280px). Below that they
  // are all in the menu, so the toggle has to stay until then.
  it('keeps the menu toggle until xl for signed-in managers, when the whole bar fits', () => {
    render(<MainNavigation />);

    const toggle = screen.getByRole('button', { name: 'Open navigation' });
    expect(toggle).toHaveClass('xl:hidden');
    expect(toggle).not.toHaveClass('lg:hidden');
    expect(screen.getByRole('navigation', { name: 'Main' })).toHaveClass('xl:flex');
  });

  it('keeps notifications in the bar below xl, where the menu has none', () => {
    render(<MainNavigation />);

    const bell = screen.getByRole('button', { name: 'All notifications' });
    expect(bell.closest('.hidden')).toBeNull();
  });

  it('links to /account from the mobile account section', async () => {
    const user = userEvent.setup();
    render(<MainNavigation />);

    await user.click(screen.getByRole('button', { name: 'Open navigation' }));

    const accountLink = screen.getByRole('link', { name: 'Account settings' });
    expect(accountLink).toHaveAttribute('href', '/account');
  });

  it.each([
    ['signed in', signedInUser, ['Players', 'Rankings']],
    ['visiting', null, ['Players']],
  ])(
    'draws the focus ring inside each menu row and closes the menu on a tap, %s',
    async (_who, viewer, names) => {
      mocks.user = viewer;
      mocks.pathname = '/players/player-1';
      const user = userEvent.setup();
      render(<MainNavigation />);

      for (const name of names) {
        await user.click(screen.getByRole('button', { name: 'Open navigation' }));
        const menu = screen.getByRole('navigation', { name: 'Menu' });
        const row = within(menu).getByRole('link', { name: new RegExp(`^${name}`) });
        expect(row).toHaveClass(...focusInset.split(' '));
        if (name === 'Players') expect(row).toHaveAttribute('aria-current', 'page');
        else expect(row).not.toHaveAttribute('aria-current');

        row.addEventListener('click', (event) => event.preventDefault());
        await user.click(row);
        expect(screen.queryByRole('navigation', { name: 'Menu' })).not.toBeInTheDocument();
      }
    }
  );

  it('hides the menu toggle from lg for visitors, whose bar already has every link', () => {
    mocks.user = null;
    render(<MainNavigation />);

    expect(screen.getByRole('button', { name: 'Open navigation' }).className).toContain(
      'lg:hidden'
    );
  });
});
