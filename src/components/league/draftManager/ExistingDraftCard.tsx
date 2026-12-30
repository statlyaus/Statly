'use client';

import { DraftOrderSection } from './DraftOrderSection';
import { DraftPickTradesSection } from './DraftPickTradesSection';
import type { ExistingDraft } from '../draftManagerHelpers';
import type { DraftManagerState } from './useDraftManager';
import { useExistingDraftOrder } from './useExistingDraftOrder';

/** A created draft's order, until it starts, and its pick swaps. The header says where it is up to. */
export function ExistingDraftCard({
  manager,
  existingDraft,
}: {
  manager: DraftManagerState;
  existingDraft: ExistingDraft;
}) {
  const { isCommissioner } = manager;
  const { isSavingOrder, ...order } = useExistingDraftOrder(manager, existingDraft);
  const canSetOrder =
    isCommissioner && existingDraft.status === 'SCHEDULED' && existingDraft.order.length > 0;

  return (
    <div className="border-t border-border p-6 empty:hidden max-md:p-4 [&>*:first-child]:mt-0">
      {canSetOrder && (
        <DraftOrderSection
          manager={order}
          busy={isSavingOrder}
          description={
            existingDraft.pickOrder === 'random'
              ? 'The order is random. A team that joins before the draft takes a random place.'
              : 'This order was set by hand. A team that joins before the draft goes last.'
          }
        />
      )}
      <DraftPickTradesSection manager={manager} existingDraft={existingDraft} />
    </div>
  );
}
