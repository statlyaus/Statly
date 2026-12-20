import type { AnchorHTMLAttributes, ReactNode } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import Button from '@/components/ui/Button';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...props
  }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; children: ReactNode }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/hooks/useAccessibility', () => ({
  useReducedMotion: () => true,
}));

describe('Button accessibility', () => {
  it('makes a disabled link-style button inert and removes it from sequential focus', () => {
    const onClick = vi.fn();
    render(
      <Button href="/dashboard" disabled onClick={onClick}>
        Dashboard
      </Button>
    );

    const button = screen.getByRole('button', { name: 'Dashboard' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('tabindex', '-1');
    // The recipe styles aria-disabled the same as disabled: dashed, muted, no tilt.
    expect(button).toHaveClass(
      'aria-disabled:cursor-not-allowed',
      'aria-disabled:border-dashed',
      'aria-disabled:text-muted-foreground'
    );

    fireEvent.click(button);

    expect(onClick).not.toHaveBeenCalled();
  });

  it('makes a loading link-style button inert', () => {
    const onClick = vi.fn();
    render(
      <Button href="/dashboard" loading loadingText="Opening dashboard" onClick={onClick}>
        Dashboard
      </Button>
    );

    const button = screen.getByRole('button', { name: 'Opening dashboard' });
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveAttribute('tabindex', '-1');

    fireEvent.click(button);

    expect(onClick).not.toHaveBeenCalled();
  });

  it('preserves activation and keyboard focus for an enabled link-style button', () => {
    const onClick = vi.fn();
    render(
      <Button href="#dashboard" onClick={onClick}>
        Dashboard
      </Button>
    );

    const button = screen.getByRole('button', { name: 'Dashboard' });
    expect(button).toHaveAttribute('aria-disabled', 'false');
    expect(button).not.toHaveAttribute('tabindex', '-1');

    fireEvent.click(button);

    expect(onClick).toHaveBeenCalledOnce();
  });

  it('preserves native disabled-button behavior', () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Save
      </Button>
    );

    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeDisabled();

    fireEvent.click(button);

    expect(onClick).not.toHaveBeenCalled();
  });

  it('uses the primary role for primary actions and moves only when motion is allowed', () => {
    render(<Button onClick={vi.fn()}>Save</Button>);

    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toHaveClass(
      'bg-product-accent',
      'text-product-accent-foreground',
      'min-h-11',
      'rounded-cut'
    );
    expect(button.className).not.toMatch(/bg-blue-/);
    const motionClasses = button.className
      .split(/\s+/)
      .filter((name) => /(?:^|:)-?(?:scale|rotate)-/.test(name));
    expect(motionClasses.length).toBeGreaterThan(0);
    for (const name of motionClasses) expect(name).toMatch(/^motion-safe:/);
  });

  it('marks destructive actions with the destructive token', () => {
    render(
      <Button variant="danger" onClick={vi.fn()}>
        Delete
      </Button>
    );

    expect(screen.getByRole('button', { name: 'Delete' })).toHaveClass('bg-product-danger');
  });

  it('lets a caller override recipe classes instead of stacking conflicting ones', () => {
    render(
      <Button onClick={vi.fn()} className="min-h-0 px-0">
        Compact
      </Button>
    );

    const button = screen.getByRole('button', { name: 'Compact' });
    expect(button).toHaveClass('min-h-0', 'px-0');
    expect(button).not.toHaveClass('min-h-11', 'px-6');
  });

  it('forwards native ARIA and data attributes on both button and link variants', () => {
    render(
      <>
        <Button aria-label="Close panel" aria-expanded={true} data-testid="native-btn">
          X
        </Button>
        <Button href="/leagues" aria-label="View leagues" data-testid="link-btn">
          Leagues
        </Button>
      </>
    );

    const nativeBtn = screen.getByTestId('native-btn');
    expect(nativeBtn).toHaveAttribute('aria-label', 'Close panel');
    expect(nativeBtn).toHaveAttribute('aria-expanded', 'true');
    expect(nativeBtn).toHaveAttribute('type', 'button');

    const linkBtn = screen.getByTestId('link-btn');
    expect(linkBtn).toHaveAttribute('aria-label', 'View leagues');
  });
});
