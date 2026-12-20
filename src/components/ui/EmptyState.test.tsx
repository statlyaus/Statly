import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { EmptyState } from './EmptyState';

describe('EmptyState', () => {
  it('says why the view is empty and offers the one way forward', () => {
    const { container } = render(
      <EmptyState
        message="No players match those filters."
        action={<button type="button">Clear filters</button>}
      />
    );

    expect(screen.getByText('No players match those filters.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Clear filters' })).toBeInTheDocument();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    const ball = container.querySelector('svg');
    expect(ball).toHaveAttribute('aria-hidden', 'true');
    expect(ball?.getAttribute('class')).toContain('motion-safe:animate-sherrin-roll');
  });

  it('marks a feature that is not built yet', () => {
    const { container } = render(
      <EmptyState
        title="Head-to-head history"
        headingLevel={3}
        titleId="h2h"
        comingSoon
        message="Every result between two teams in your league will show here."
      />
    );

    expect(screen.getByText('Coming soon')).toBeInTheDocument();
    const heading = screen.getByRole('heading', { level: 3, name: 'Head-to-head history' });
    expect(heading).toHaveAttribute('id', 'h2h');
    expect(container.firstElementChild?.className).toContain('border-dashed border-primary');
  });

  it('gives every drawing its own pencil filter', () => {
    const { container } = render(
      <>
        <EmptyState message="One." />
        <EmptyState message="Two." />
      </>
    );
    const ids = [...container.querySelectorAll('filter')].map((filter) => filter.id);

    expect(new Set(ids).size).toBe(2);
  });

  it('supports a compact inline layout with optional detail copy', () => {
    const { container } = render(
      <EmptyState
        layout="inline"
        message="You are not in a comp yet."
        detail="Your weekly tips count automatically in every comp you join."
      />
    );

    expect(screen.getByText('You are not in a comp yet.')).toBeInTheDocument();
    expect(
      screen.getByText('Your weekly tips count automatically in every comp you join.')
    ).toBeInTheDocument();
    expect(container.firstElementChild?.className).toContain('sm:flex-row');
    expect(container.querySelector('svg')?.getAttribute('class')).toContain(
      'motion-safe:animate-sherrin-roll'
    );
  });
});
