'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Info } from 'lucide-react';

import { focusOutline, textLinkStyles } from '@/components/ui/controlStyles';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { STATLY_Z_DESCRIPTION } from '@/lib/statlyZPresentation';
import { cn } from '@/lib/utils';

export function StatlyZInfoPopover({
  align = 'end',
  className,
}: {
  align?: 'start' | 'end';
  className?: string;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);

  return (
    <div className={cn('relative inline-flex items-center', className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label="About Statly Z"
          className={cn(
            'inline-flex min-h-11 min-w-11 items-center justify-center rounded-cut text-muted-foreground transition-colors hover:bg-background hover:text-foreground sm:size-8',
            focusOutline
          )}
        >
          <Info className="h-3.5 w-3.5" aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent
          align={align}
          aria-label="About Statly Z"
          className="w-72 p-3 text-left font-sans text-xs font-normal normal-case tracking-normal leading-5 text-foreground"
        >
          <p>{STATLY_Z_DESCRIPTION}</p>
          <p className="mt-2">
            <Link
              href="/help#draft"
              onClick={() => setOpen(false)}
              className={`${textLinkStyles} text-xs`}
            >
              How Statly Z works
            </Link>
          </p>
        </PopoverContent>
      </Popover>
    </div>
  );
}
