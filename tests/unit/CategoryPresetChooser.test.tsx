import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

import { CategoryPresetChooser } from '@/components/league/setup/CategoryPresetChooser';
import { getCategoryPreset } from '@/lib/leagues/categoryPresets';

describe('CategoryPresetChooser', () => {
  it('guides an admin with three questions and applies the recommended preset', () => {
    const onChange = vi.fn();
    const standard = getCategoryPreset('statly_standard');

    render(
      <CategoryPresetChooser
        categories={[...standard.categories]}
        categoryDirections={standard.categoryDirections}
        onChange={onChange}
      />
    );

    // Answer Q1: experienced with categories, Q2: punish errors -> recommends Trench Warfare
    fireEvent.click(screen.getByRole('button', { name: /We know category fantasy/i }));
    fireEvent.click(screen.getByRole('button', { name: /Yes — punish turnovers or clangers/i }));

    expect(screen.getByText(/Recommended match: Trench Warfare/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Use Trench Warfare/i }));

    const trench = getCategoryPreset('trench_warfare');
    expect(onChange).toHaveBeenLastCalledWith({
      categories: [...trench.categories],
      categoryDirections: expect.objectContaining({ turnovers: 'LOW_WINS' }),
    });
  });

  it('lets an admin switch directly between the 6 presets and customise categories with balance warnings', () => {
    const onChange = vi.fn();
    const standard = getCategoryPreset('statly_standard');

    const { rerender } = render(
      <CategoryPresetChooser
        categories={[...standard.categories]}
        categoryDirections={standard.categoryDirections}
        onChange={onChange}
      />
    );

    // Direct preset switch to Full-Field Ruck
    fireEvent.click(screen.getByRole('button', { name: /Full-Field Ruck/i }));
    const ruck = getCategoryPreset('full_field_ruck');
    expect(onChange).toHaveBeenLastCalledWith({
      categories: [...ruck.categories],
      categoryDirections: expect.any(Object),
    });

    // Re-render with an all-attack counting configuration to verify live balance warnings
    rerender(
      <CategoryPresetChooser
        categories={['goals', 'goalAssists', 'inside50s', 'clearances', 'kicks']}
        categoryDirections={{}}
        onChange={onChange}
      />
    );

    expect(screen.getByText(/No defensive-specialist category selected/i)).toBeInTheDocument();
    expect(
      screen.getByText(/All selected categories are pure counting stats/i)
    ).toBeInTheDocument();
  });

  it('disables all interactive controls when locked', () => {
    const onChange = vi.fn();
    const standard = getCategoryPreset('statly_standard');

    render(
      <CategoryPresetChooser
        categories={[...standard.categories]}
        categoryDirections={standard.categoryDirections}
        disabled
        onChange={onChange}
      />
    );

    const ruckButton = screen.getByRole('button', { name: /Full-Field Ruck/i });
    expect(ruckButton).toBeDisabled();
    fireEvent.click(ruckButton);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('lets a locked custom league expand and view its selected categories read-only', () => {
    const onChange = vi.fn();

    render(
      <CategoryPresetChooser
        categories={['goals', 'hitouts', 'turnovers']}
        categoryDirections={{ turnovers: 'LOW_WINS' }}
        disabled
        onChange={onChange}
      />
    );

    const viewToggle = screen.getByRole('button', { name: /View selected categories/i });
    expect(viewToggle).toBeEnabled();
    fireEvent.click(viewToggle);

    const directionSelect = screen.getByLabelText('Turnovers');
    expect(directionSelect).toBeDisabled();
    expect(directionSelect).toHaveValue('LOW_WINS');
  });
});
