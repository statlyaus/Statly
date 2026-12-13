import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { DisclosureChevron, disclosureSummary } from './Disclosure';

describe('DisclosureChevron', () => {
  it('points right while closed and turns down when open, hidden from screen readers', () => {
    const { container, rerender } = render(<DisclosureChevron open={false} />);
    const icon = container.querySelector('svg');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon).not.toHaveClass('rotate-90');

    rerender(<DisclosureChevron open />);
    expect(container.querySelector('svg')).toHaveClass('rotate-90');
  });
});

describe('disclosureSummary', () => {
  it('gives a summary a 44px target and the dashed outline focus, keeping the native triangle', () => {
    expect(disclosureSummary).toContain('min-h-11');
    expect(disclosureSummary).toContain('focus-visible:outline-dashed');
    expect(disclosureSummary.split(/\s+/)).not.toContain('flex');
    expect(disclosureSummary.split(/\s+/)).not.toContain('list-none');
  });
});
