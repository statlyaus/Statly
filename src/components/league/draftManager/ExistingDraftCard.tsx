'use client';

import { CheckCircle2, Play } from 'lucide-react';
import { buttonStyles } from '@/components/ui/controlStyles';
import { formatOvernightPauseWindow, normalizeOvernightPauseWindow } from '@/lib/draftQuietHours';
import { formatPickClock, isSlowDraftPickSeconds } from '@/lib/draftSettings';
import { formatLeagueTime } from '@/lib/leagueTime';
import { DraftOrderSection } from './DraftOrderSection';
import { DraftPickTradesSection } from './DraftPickTradesSection';
import { getStatusBadge } from './draftManagerParts';
import type { ExistingDraft } from '../draftManagerHelpers';
import type { DraftManagerState } from './useDraftManager';
import { useExistingDraftOrder } from './useExistingDraftOrder';

/** The league's draft once created: its status, a way into the room and, until it starts, its order. */
export function ExistingDraftCard({
  manager,
  existingDraft,
}: {
  manager: DraftManagerState;
  existingDraft: ExistingDraft;
}) {
  const { draftSettings, isCommissioner, joinDraftRoom } = manager;
  const { isSavingOrder, ...order } = useExistingDraftOrder(manager, existingDraft);
  const canSetOrder =
    isCommissioner && existingDraft.status === 'SCHEDULED' && existingDraft.order.length > 0;
  const quietWindowLabel = isSlowDraftPickSeconds(draftSettings.timePerPick)
    ? formatOvernightPauseWindow(
        normalizeOvernightPauseWindow(
          draftSettings.overnightPauseStartHour,
          draftSettings.overnightPauseEndHour
        )
      )
    : null;

  return (
    <div className="p-6 max-md:p-4">
      <div className="flex items-center justify-between max-md:flex-col max-md:items-stretch max-md:gap-4">
        <div>
          <div className="mb-2 flex items-center space-x-3 max-md:flex-wrap">
            <CheckCircle2 aria-hidden="true" className="h-5 w-5 text-primary" />
            <h3 className="font-semibold text-foreground">Draft created</h3>
            {getStatusBadge(existingDraft.status)}
          </div>
          <p className="mb-1 text-sm text-muted-foreground">
            Draft ID: <span className="text-xs max-md:break-all">{existingDraft.id}</span>
          </p>
          <p className="text-sm text-muted-foreground">
            Scheduled: {formatLeagueTime(existingDraft.startAt, draftSettings.timeZone)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Pick clock: {formatPickClock(draftSettings.timePerPick)}
            {quietWindowLabel ? ` · overnight pause ${quietWindowLabel}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={joinDraftRoom}
          className={buttonStyles({ variant: 'primary' })}
        >
          <Play aria-hidden="true" className="size-5" />
          <span>Join Draft Room</span>
        </button>
      </div>
      {canSetOrder && (
        <div className="mt-6">
          <DraftOrderSection
            manager={order}
            busy={isSavingOrder}
            description={
              existingDraft.pickOrder === 'random'
                ? 'The order is random. A team that joins before the draft takes a random place.'
                : 'This order was set by hand. A team that joins before the draft goes last.'
            }
          />
        </div>
      )}
      <DraftPickTradesSection manager={manager} existingDraft={existingDraft} />
    </div>
  );
}
