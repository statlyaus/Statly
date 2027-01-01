import { ArrowDown } from 'lucide-react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

/** Floats over the end of a timeline while newer items wait below, or the reader is well above it. */
export default function ShowNewButton({
  count,
  away = false,
  noun,
  onClick,
}: {
  count: number;
  /** The reader is more than a screen above the end. */
  away?: boolean;
  noun: string;
  onClick: () => void;
}): React.JSX.Element | null {
  if (count === 0 && !away) return null;
  const iconLabel = count > 0 ? undefined : 'Jump to latest';
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={iconLabel}
      title={iconLabel}
      className={cn(
        buttonStyles({ variant: count > 0 ? 'primary' : 'outline', size: 'sm' }),
        'absolute bottom-3 z-10 min-h-10 rounded-full shadow-hard max-md:min-h-11',
        count > 0 ? 'left-1/2 -translate-x-1/2 px-4' : 'right-4 w-10 px-0 max-md:w-11'
      )}
    >
      {count > 0 ? <span>{`${count} new ${noun}${count === 1 ? '' : 's'}`}</span> : null}
      <ArrowDown className="size-4" aria-hidden="true" />
    </button>
  );
}
