import { forwardRef, type InputHTMLAttributes } from 'react';
import { Search } from 'lucide-react';

import { fieldStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

export interface SearchFieldProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'size'
> {
  size?: 'md' | 'sm';
  wrapperClassName?: string;
}

/**
 * Standard search field built on `fieldStyles`: a leading `Search` icon, `type="search"`,
 * and `enterKeyHint="search"` so touch keyboards show the Search key.
 */
export const SearchField = forwardRef<HTMLInputElement, SearchFieldProps>(function SearchField(
  { size = 'md', wrapperClassName, className, ...props },
  ref
) {
  return (
    <div className={cn('relative', wrapperClassName)}>
      <Search
        className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-field-placeholder"
        aria-hidden="true"
      />
      <input
        ref={ref}
        type="search"
        enterKeyHint="search"
        className={cn(fieldStyles({ size }), 'pl-9', className)}
        {...props}
      />
    </div>
  );
});
