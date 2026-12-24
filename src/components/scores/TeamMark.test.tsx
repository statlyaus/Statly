import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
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

  it('puts initials on ink everywhere, and on cobalt only for the first side of a matchup', () => {
    const { rerender } = render(<TeamMark teamName="Robbo Rockers" logoUrl={null} />);
    expect(screen.getByText('RR')).toHaveClass('ground-ink');

    rerender(<TeamMark teamName="Robbo Rockers" logoUrl={null} side="cobalt" />);
    expect(screen.getByText('RR')).toHaveClass('ground-cobalt');
  });
});
