'use client';

import { X } from 'lucide-react';
import { focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

export function SearchClearButton({
  onClear,
  label = 'Clear search',
  className,
}: {
  onClear: () => void;
  label?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClear}
      aria-label={label}
      className={cn(
        'absolute inset-y-0 right-0 flex min-w-11 items-center justify-center rounded-cut text-muted-foreground transition-colors hover:text-foreground',
        focusOutline,
        className
      )}
    >
      <X className="size-4" aria-hidden="true" />
    </button>
  );
}
