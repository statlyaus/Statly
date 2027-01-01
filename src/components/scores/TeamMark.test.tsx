import '@testing-library/jest-dom/vitest';
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { TeamMark } from './MatchupScore';

describe('TeamMark', () => {
  it('frames the team symbol the way its owner set it in team settings', () => {
    const { container } = render(
      <TeamMark
        teamName="Magpies"
        logoUrl="https://cdn.example.com/magpies.png"
        logoFraming={{ positionX: 70, positionY: 30, zoom: 2 }}
      />
    );

    expect(container.querySelector('img')).toHaveStyle({
      objectPosition: '70% 30%',
      transform: 'scale(2)',
    });
  });

  it('shows the symbol centred at full size when it has no framing', () => {
    const { container } = render(
      <TeamMark teamName="Magpies" logoUrl="https://cdn.example.com/magpies.png" />
    );

    expect(container.querySelector('img')).not.toHaveAttribute('style');
  });

  it('gives a team with no picture the same symbol and colour everywhere, and no initials', () => {
    const { container } = render(
      <>
        <TeamMark teamName="Punt Road Pirates" logoUrl={null} size="sm" />
        <TeamMark teamName=" punt road pirates" logoUrl={null} size="xl" />
      </>
    );

    const [small, large] = container.querySelectorAll('[data-illustration]');
    expect(small?.querySelector('svg')).toHaveClass('lucide-skull');
    expect(large?.querySelector('svg')).toHaveClass('lucide-skull');
    expect(large?.getAttribute('style')).toBe(small?.getAttribute('style'));
    expect(container).toHaveTextContent(/^$/);
  });
});
