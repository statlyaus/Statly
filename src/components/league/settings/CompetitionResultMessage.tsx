'use client';

import { useEffect, useRef, type ReactNode } from 'react';

import { alertStyles } from '@/components/ui/controlStyles';

import type { CompetitionResult } from './useCompetitionSettings';

/**
 * The result of a change, beside what was changed. It takes focus because the button that was pressed
 * was switched off while the change saved, which drops its focus.
 */
export function CompetitionResultMessage({
  at,
  result,
  children,
}: {
  at: string;
  result: CompetitionResult | null;
  children?: ReactNode;
}): React.JSX.Element | null {
  const messageRef = useRef<HTMLParagraphElement>(null);
  const shown = result?.at === at ? result : null;

  useEffect(() => {
    if (shown) messageRef.current?.focus();
  }, [shown]);

  if (!shown) return null;
  return (
    <div
      className={alertStyles({
        tone: shown.isError ? 'error' : 'success',
        className: 'flex flex-wrap items-center justify-between gap-3 p-3 text-sm',
      })}
    >
      <p
        ref={messageRef}
        role={shown.isError ? 'alert' : 'status'}
        tabIndex={-1}
        className="min-w-0 font-medium outline-none"
      >
        {shown.text}
      </p>
      {children}
    </div>
  );
}
