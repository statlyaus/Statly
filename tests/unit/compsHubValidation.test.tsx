import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import { CompsHub } from '@/components/tipping/CompsHub';

describe('CompsHub tipping name validation', () => {
  it('focuses the tipping name input and shows an error when joining without a name', () => {
    render(<CompsHub comps={[]} initialCode="ABCD1234" initialDisplayName="" />);

    const joinButton = screen.getByRole('button', { name: 'Join comp' });
    expect(joinButton).toBeEnabled();

    fireEvent.click(joinButton);

    const nameInput = screen.getByLabelText('Your tipping name');
    expect(nameInput).toHaveFocus();
    expect(nameInput).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your tipping name above first.');

    fireEvent.change(nameInput, { target: { value: 'Rob' } });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(nameInput).toHaveAttribute('aria-invalid', 'false');
  });

  it('focuses the tipping name input and shows an error when starting a comp without a name', () => {
    render(<CompsHub comps={[]} initialCode="" initialDisplayName="" />);

    fireEvent.change(screen.getByLabelText('Comp name'), { target: { value: 'Office Footy' } });
    const startButton = screen.getByRole('button', { name: 'Start comp' });
    expect(startButton).toBeEnabled();

    fireEvent.click(startButton);

    const nameInput = screen.getByLabelText('Your tipping name');
    expect(nameInput).toHaveFocus();
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your tipping name above first.');
  });
});
