import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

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

  it('opens the category list as text when locked, with nothing in it to change', () => {
    const onChange = vi.fn();
    const trench = getCategoryPreset('trench_warfare');

    render(
      <CategoryPresetChooser
        categories={[...trench.categories]}
        categoryDirections={trench.categoryDirections}
        locked
        onChange={onChange}
      />
    );

    const toggle = screen.getByRole('button', { name: 'Show all categories' });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveAccessibleName('Hide all categories');

    const list = within(screen.getByRole('list', { name: 'Scoring categories' }));
    expect(list.getAllByRole('listitem')).toHaveLength(trench.categories.length);
    expect(list.getByText('Goals').closest('li')).toHaveTextContent('Goals: higher wins');
    expect(list.getByText('Turnovers').closest('li')).toHaveTextContent('Turnovers: lower wins');
    expect(screen.getByText(/^Not scored:/)).toHaveTextContent('Kicks');

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    for (const button of screen.getAllByRole('button')) {
      if (button !== toggle) expect(button).toBeDisabled();
    }
    expect(onChange).not.toHaveBeenCalled();
  });
});
