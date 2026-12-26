'use client';

import { useId } from 'react';
import { RefreshCw } from 'lucide-react';
import { buttonStyles } from '@/components/ui/controlStyles';
import { MoveButtons, SortableList } from '@/components/ui/SortableList';
import type { DraftPickOrderMode } from '@/lib/draftSettings';
import type { DraftManagerState } from './useDraftManager';

interface DraftOrderSectionProps {
  manager: Pick<
    DraftManagerState,
    'draftOrderRandomized' | 'randomizeDraftOrder' | 'reorderDraftOrder'
  > & {
    draftOrderMembers: ReadonlyArray<{ id: string; teamName: string; role?: string }>;
  } & Partial<Pick<DraftManagerState, 'draftSettings' | 'setDraftSettings'>>;
  description?: string;
  /** While a save is in flight changes are ignored, but the controls keep focus. */
  busy?: boolean;
}

/**
 * Draft order list the commissioner can randomise, drag into order or move with the arrows. The
 * order mode is a choice only while the draft is being set up, when `draftSettings` is given.
 */
export function DraftOrderSection({
  manager,
  description = 'Randomise the order or fine-tune the queue before creating the room.',
  busy = false,
}: DraftOrderSectionProps) {
  const titleId = useId();
  const {
    draftOrderRandomized,
    draftSettings,
    setDraftSettings,
    draftOrderMembers,
    randomizeDraftOrder,
    reorderDraftOrder,
  } = manager;

  return (
    <section
      className="border border-border bg-background p-5 max-md:border-x-0 max-md:border-b-0 max-md:bg-transparent max-md:px-0 max-md:pb-0"
      aria-labelledby={titleId}
    >
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h4 id={titleId} className="heading-card text-foreground">
            Draft order
          </h4>
          <p className="mt-1 text-sm text-muted-foreground">{description}</p>
        </div>
        <button
          type="button"
          onClick={randomizeDraftOrder}
          aria-disabled={busy || undefined}
          className={buttonStyles()}
        >
          <RefreshCw aria-hidden="true" className="size-5" />
          Randomise
        </button>
      </div>
      {draftSettings && setDraftSettings && (
        <>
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
        </>
      )}
      {draftOrderRandomized && (
        <p role="status" className="mt-2 text-xs font-medium text-primary">
          Draft order randomised.
        </p>
      )}
      <SortableList
        items={draftOrderMembers}
        getId={(member) => member.id}
        getName={(member) => member.teamName}
        onMove={reorderDraftOrder}
        busy={busy}
        label="Draft order"
        className="mt-3 max-h-64 overflow-y-auto border max-md:max-h-none border-border [scrollbar-gutter:stable]"
        rowClassName="flex items-center justify-between gap-3 border-b border-border bg-card pl-3 pr-4 py-3 last:border-b-0"
        renderRow={(member, index, handle) => (
          <>
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-semibold text-foreground">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="break-words text-sm font-medium text-foreground">{member.teamName}</p>
                {member.role && <p className="text-xs text-muted-foreground">{member.role}</p>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <MoveButtons
                name={member.teamName}
                index={index}
                count={draftOrderMembers.length}
                listName="draft order"
                busy={busy}
                onMove={reorderDraftOrder}
              />
              {handle}
            </div>
          </>
        )}
      />
    </section>
  );
}
