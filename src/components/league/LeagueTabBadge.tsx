export function TabBadge({ count, label = 'unread' }: { count: number; label?: string }) {
  return (
    <span className="min-w-5 rounded-sm bg-primary px-1.5 text-center text-xs font-bold leading-5 text-primary-foreground">
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">
        {' '}
        {count} {label}
      </span>
    </span>
  );
}
