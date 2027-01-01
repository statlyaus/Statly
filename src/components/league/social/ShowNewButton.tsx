import { buttonStyles } from '@/components/ui/controlStyles';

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
  return (
    <button
      type="button"
      onClick={onClick}
      className={buttonStyles({
        variant: count > 0 ? 'primary' : 'outline',
        size: 'sm',
        className: 'absolute bottom-3 left-1/2 z-10 -translate-x-1/2 shadow-hard',
      })}
    >
      {count > 0 ? `Show ${count} new ${noun}${count === 1 ? '' : 's'}` : 'Jump to latest'}
    </button>
  );
}
