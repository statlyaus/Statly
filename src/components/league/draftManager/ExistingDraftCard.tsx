'use client';

import { motion } from 'framer-motion';
import { CheckCircleIcon, PlayIcon } from '@heroicons/react/24/outline';
import { buttonStyles } from '@/components/ui/controlStyles';
import { formatLeagueTime } from '@/lib/leagueTime';
import { getStatusBadge } from './draftManagerParts';
import type { ExistingDraft } from '../draftManagerHelpers';
import type { DraftManagerState } from './useDraftManager';

/** The league's draft once created, with its status and a way into the room. */
export function ExistingDraftCard({
  manager,
  existingDraft,
}: {
  manager: DraftManagerState;
  existingDraft: ExistingDraft;
}) {
  const { draftSettings, joinDraftRoom } = manager;

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="m-6 border border-border bg-muted/50 p-4"
    >
      <div className="flex items-center justify-between">
        <div>
          <div className="mb-2 flex items-center space-x-3">
            <CheckCircleIcon className="h-5 w-5 text-primary" />
            <h3 className="font-semibold text-foreground">Draft Created</h3>
            {getStatusBadge(existingDraft.status)}
          </div>
          <p className="mb-1 text-sm text-muted-foreground">
            Draft ID: <span className="font-mono text-xs">{existingDraft.id}</span>
          </p>
          <p className="text-sm text-muted-foreground">
            Scheduled: {formatLeagueTime(existingDraft.startAt, draftSettings.timeZone)}
          </p>
        </div>
        <button
          type="button"
          onClick={joinDraftRoom}
          className={buttonStyles({ variant: 'primary' })}
        >
          <PlayIcon className="size-5" />
          <span>Join Draft Room</span>
        </button>
      </div>
    </motion.div>
  );
}
