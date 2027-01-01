import { DisclosureChevron } from '@/components/ui/Disclosure';
import { buttonStyles, chipStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';

/** Opens the filters in place on phones, and says how many are set while they are out of sight. */
export function PhoneFiltersButton({
  open,
  count,
  panelId,
  onToggle,
  disabled,
}: {
  open: boolean;
  count: number;
  disabled?: boolean;
  panelId: string;
  onToggle: () => void;
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-controls={panelId}
      disabled={disabled}
      onClick={onToggle}
      className={cn(buttonStyles(), 'gap-1 px-3 md:hidden print:hidden')}
    >
      <DisclosureChevron open={open} />
      Filters{count > 0 ? ` (${count})` : ''}
    </button>
  );
}

/** Does a second tap on a column header's job, for a list with no header row. */
export function ReverseOrderChip({
  reversed,
  onToggle,
  className,
}: {
  reversed: boolean;
  onToggle: () => void;
  className?: string;
}): React.JSX.Element {
  return (
    <button
      type="button"
      aria-pressed={reversed}
      onClick={onToggle}
      className={cn(chipStyles({ picked: reversed }), 'justify-center px-3', className)}
    >
      Reverse order
    </button>
  );
}

/** "Contested Possessions" in the shared table, "Contested possessions" in a menu. */
export function categoryOptionLabel(key: FantasyCategoryKey): string {
  const { label } = FANTASY_CATEGORIES[key];
  return label.charAt(0) + label.slice(1).toLowerCase();
}
