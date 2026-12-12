'use client';

import { ArrowDownIcon, ArrowPathIcon, ArrowUpIcon } from '@heroicons/react/24/outline';
import { buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { DraftPickOrderMode } from '@/lib/draftSettings';
import type { DraftManagerState } from './useDraftManager';

/** Draft order list the commissioner can randomise or reorder. */
export function DraftOrderSection({ manager }: { manager: DraftManagerState }) {
  const {
    draftOrderRandomized,
    draftSettings,
    setDraftSettings,
    draftOrderMembers,
    randomizeDraftOrder,
    moveDraftOrderMember,
  } = manager;

  return (
    <section className="border border-border bg-background p-5">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h4 className="text-base font-semibold text-foreground">Draft Order</h4>
          <p className="mt-1 text-sm text-muted-foreground">
            Randomise the order or fine-tune the queue before creating the room.
          </p>
        </div>
        <button type="button" onClick={randomizeDraftOrder} className={buttonStyles()}>
          <ArrowPathIcon className="size-5" />
          Randomise
        </button>
      </div>
      <label htmlFor="pickOrder" className="mb-1 block text-sm font-medium text-foreground">
        Order mode
      </label>
      <select
        id="pickOrder"
        value={draftSettings.pickOrder}
        onChange={(e) =>
          setDraftSettings((prev) => ({
            ...prev,
            pickOrder: e.target.value as DraftPickOrderMode,
          }))
        }
        className="h-11 w-full rounded-cut border border-input bg-background px-3 text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring"
      >
        <option value="random">Randomised order</option>
        <option value="manual">Manual order</option>
      </select>
      {draftOrderRandomized && (
        <p className="mt-2 text-xs font-medium text-primary">Draft order randomised.</p>
      )}
      <div className="mt-3 max-h-64 overflow-y-auto border border-border">
        {draftOrderMembers.map((member, index) => (
          <div
            key={member.id}
            className="flex items-center justify-between gap-3 border-b border-border bg-card px-3 py-3 last:border-b-0"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-semibold text-foreground">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{member.teamName}</p>
                <p className="text-xs text-muted-foreground">{member.role}</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => moveDraftOrderMember(member.id, -1)}
                disabled={index === 0}
                aria-label={`Move ${member.teamName} up in draft order`}
                className={cn(buttonStyles({ size: 'sm' }), 'size-9 px-0')}
              >
                <ArrowUpIcon className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => moveDraftOrderMember(member.id, 1)}
                disabled={index === draftOrderMembers.length - 1}
                aria-label={`Move ${member.teamName} down in draft order`}
                className={cn(buttonStyles({ size: 'sm' }), 'size-9 px-0')}
              >
                <ArrowDownIcon className="size-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
