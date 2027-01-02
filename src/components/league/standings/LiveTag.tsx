import { cn } from '@/lib/utils';

/** Scores on this card are still changing. */
export function LiveTag({ className }: { className?: string }): React.JSX.Element {
  return (
    <span
      data-status="live"
      className={cn(
        'inline-flex items-center gap-1.5 text-[0.8125rem] font-bold text-status-live',
        className
      )}
    >
      <span aria-hidden="true" className="size-2 rounded-full bg-status-live" />
      Live
    </span>
  );
}
