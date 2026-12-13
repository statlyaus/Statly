import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { FinalsChance, FormChips } from './StandingsBits';

/** An empty standings cell shows a dash, and a screen reader hears what the dash means. */

describe('empty standings cells', () => {
  it('says a finals chance is not known yet, behind its dash', () => {
    const { container } = render(<FinalsChance finals={null} />);
    expect(screen.getByText('No finals chance yet')).toHaveClass('sr-only');
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('–');
  });

  it('says a team has no results yet, behind its dash', () => {
    const { container } = render(<FormChips form={[]} />);
    expect(screen.getByText('No results yet')).toHaveClass('sr-only');
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent('–');
  });
});
