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

  it('shows a compact tipping identity strip when pre-filled and expands on Change name', () => {
    render(<CompsHub comps={[]} initialCode="" initialDisplayName="Robert Addison" />);

    expect(screen.getByText('Robert Addison')).toBeInTheDocument();
    expect(screen.queryByLabelText('Your tipping name')).toBeNull();
    expect(
      screen.getByText('Your weekly tips count automatically in every comp you join.')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Change name' }));
    const nameInput = screen.getByLabelText('Your tipping name');
    expect(nameInput).toHaveValue('Robert Addison');

    fireEvent.change(nameInput, { target: { value: 'Robbo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByLabelText('Your tipping name')).toBeNull();
    expect(screen.getByText('Robbo')).toBeInTheDocument();
  });

  it('extracts an invite code when a full invite URL is pasted into Comp code', () => {
    render(<CompsHub comps={[]} initialCode="" initialDisplayName="Robert Addison" />);

    const codeInput = screen.getByLabelText('Comp code');
    fireEvent.change(codeInput, {
      target: { value: 'https://tipping.statly.com.au/tipping/comps?code=ab12cd34' },
    });

    expect(codeInput).toHaveValue('AB12CD34');
    expect(screen.getByText('Invite code extracted from the pasted link.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join comp' })).toBeEnabled();
  });

  it('highlights Join a comp as primary when opened from an invite link', () => {
    render(<CompsHub comps={[]} initialCode="K7M9P2Q4" initialDisplayName="Robert Addison" />);

    expect(screen.getByText('Invite link')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join comp' }).className).toContain(
      'bg-product-accent'
    );
    expect(screen.getByRole('button', { name: 'Start comp' }).className).not.toContain(
      'bg-product-accent'
    );
  });

  it('collapses scoring rules by default and updates the summary when customised', () => {
    render(<CompsHub comps={[]} initialCode="" initialDisplayName="Robert Addison" />);

    expect(
      screen.getByText('Away team for missed tips · no perfect-round bonus')
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Home team' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Customise' }));
    fireEvent.click(screen.getByRole('button', { name: 'Home team' }));
    fireEvent.click(screen.getByRole('button', { name: '+2' }));

    expect(
      screen.getByText('Home team for missed tips · +2 perfect-round bonus')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hide rules' }));
    expect(screen.queryByRole('button', { name: 'Home team' })).toBeNull();
  });
});
