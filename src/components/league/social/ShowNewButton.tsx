import { buttonStyles } from '@/components/ui/controlStyles';

/** Floats over the end of a timeline while newer items wait below the reader. */
export default function ShowNewButton({
  count,
  noun,
  onClick,
}: {
  count: number;
  noun: string;
  onClick: () => void;
}): React.JSX.Element | null {
  if (count === 0) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className={buttonStyles({
        variant: 'primary',
        size: 'sm',
        className: 'absolute bottom-3 left-1/2 z-10 -translate-x-1/2 shadow-hard',
      })}
    >
      {`Show ${count} new ${noun}${count === 1 ? '' : 's'}`}
    </button>
  );
}
