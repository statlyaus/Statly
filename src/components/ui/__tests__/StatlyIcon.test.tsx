import { render, screen } from '@testing-library/react';

import StatlyIcon, { type StatlyIconName } from '../StatlyIcon';

const names: StatlyIconName[] = [
  'home',
  'gauge',
  'bolt',
  'players',
  'draft',
  'basketball',
  'tools',
  'stopwatch',
  'footy',
  'trade',
  'ladder',
  'team',
  'commissioner',
  'help',
];

describe('StatlyIcon', () => {
  it.each(names)('renders %s with Lucide stroke conventions as a decorative icon', (name) => {
    const { container } = render(<StatlyIcon name={name} />);
    const svg = container.querySelector('svg');
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute('viewBox', '0 0 24 24');
    expect(svg).toHaveAttribute('fill', 'none');
    expect(svg).toHaveAttribute('stroke', 'currentColor');
    expect(svg).toHaveAttribute('stroke-width', '2');
    expect(svg).toHaveAttribute('stroke-linecap', 'round');
    expect(svg).toHaveAttribute('stroke-linejoin', 'round');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).not.toHaveAttribute('role');
    expect(svg).not.toHaveAttribute('aria-label');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg).toHaveAttribute('data-statly-icon', name);
    expect(svg?.getAttribute('class')).toContain('size-4');
    expect(svg?.querySelector('[stroke-width]')).toBeNull();
    expect(svg?.childElementCount).toBeGreaterThan(0);
  });

  it('keeps the caller size class', () => {
    const { container } = render(<StatlyIcon name="home" className="h-6 w-6" />);
    expect(container.querySelector('svg')?.getAttribute('class')).toContain('h-6 w-6');
  });

  it('exposes an accessible name when rendered standalone with a label', () => {
    render(<StatlyIcon name="trade" label="Trade offers" />);
    const icon = screen.getByRole('img', { name: 'Trade offers' });
    expect(icon.tagName.toLowerCase()).toBe('svg');
    expect(icon).not.toHaveAttribute('aria-hidden');
  });

  it('stays decorative when label is blank', () => {
    const { container } = render(<StatlyIcon name="help" label="   " />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).not.toHaveAttribute('role');
    expect(svg).not.toHaveAttribute('aria-label');
  });
});
