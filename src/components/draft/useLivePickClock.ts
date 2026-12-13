import { useEffect, useMemo, useRef, useState } from 'react';

import {
  toDraftPickTrainStateFromHeaderData,
  type LivePickHeaderData,
} from '@/lib/mappers/draftUiMappers';
import {
  buildDraftRoomSequence,
  getDraftRoomTimerState,
  type DraftRoomStatus,
} from '@/lib/draftRoomSequencing';

import {
  formatClock,
  getCrossedClockMilestone,
  normalizeDraftStatus,
  TIME_UP,
} from './livePickHeaderCopy';

export type PickAlert = 'warning' | 'your-turn' | 'next-up';

/**
 * The live pick clock: the displayed countdown, the next-up and your-turn alerts, and the screen
 * reader announcements. Expiry stays server-owned; this only interpolates the persisted deadline.
 */
export function useLivePickClock({
  draftData,
  timePerPick,
  isYourTurn,
  yourSlot,
  onAudioAlert,
}: {
  draftData: LivePickHeaderData;
  timePerPick: number;
  isYourTurn: boolean;
  yourSlot?: number;
  onAudioAlert?: (type: PickAlert) => void;
}) {
  const [timeLeft, setTimeLeft] = useState(timePerPick);
  // The clock keeps ticking through finalizing so the room notices when the pick becomes overdue.
  const [, setTickedPhase] = useState<string>();
  const [isFlashing, setIsFlashing] = useState(false);
  const [hasAlerted, setHasAlerted] = useState(false);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const onAudioAlertRef = useRef(onAudioAlert);

  useEffect(() => {
    onAudioAlertRef.current = onAudioAlert;
  }, [onAudioAlert]);

  const normalizedStatus = normalizeDraftStatus(draftData?.status);
  const sequence = useMemo(
    () =>
      buildDraftRoomSequence({
        currentPick: draftData.currentPick,
        totalPicks: draftData.totalPicks,
        participants: draftData.participants,
        picks: draftData.picks,
        yourSlot,
        status: normalizedStatus as DraftRoomStatus,
        timePerPick,
        draftType: draftData.draftType,
      }),
    [draftData, normalizedStatus, timePerPick, yourSlot]
  );
  const nextUserPick = sequence.nextUserPick;
  const picksUntilYourTurn = nextUserPick?.picksUntil ?? 0;

  const getTimerState = useMemo(
    () => () => {
      return getDraftRoomTimerState({
        status: normalizedStatus,
        timePerPick,
        pickDeadlineAt: draftData.pickDeadlineAt,
        clock: draftData.clock,
        clockReceivedAt: draftData.clockReceivedAt,
      });
    },
    [
      draftData.clock,
      draftData.clockReceivedAt,
      draftData.pickDeadlineAt,
      normalizedStatus,
      timePerPick,
    ]
  );
  const timerState = getTimerState();

  // The browser interpolates a persisted deadline for display only. Expiry actions remain server-owned.
  useEffect(() => {
    const keepsTicking = (state: ReturnType<typeof getTimerState>) =>
      state.isRunning || state.phase === 'FINALIZING';
    const initialTimerState = getTimerState();
    setTimeLeft(initialTimerState.remainingSeconds);

    if (!keepsTicking(initialTimerState)) {
      return;
    }

    if (intervalRef.current) {
      clearInterval(intervalRef.current);
    }

    const syncTimer = () => {
      const nextTimerState = getTimerState();
      setTimeLeft(nextTimerState.remainingSeconds);
      setTickedPhase(nextTimerState.phase);
      if (!keepsTicking(nextTimerState) && intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };

    intervalRef.current = setInterval(syncTimer, 1000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncTimer();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [draftData.currentPick, getTimerState]);

  useEffect(() => {
    setTimeLeft(getTimerState().remainingSeconds);
  }, [getTimerState]);

  // Alert effects for upcoming turn
  useEffect(() => {
    if (timerState.phase !== 'LIVE') return;

    if (picksUntilYourTurn === 1 && !hasAlerted) {
      setIsFlashing(true);
      setHasAlerted(true);
      onAudioAlertRef.current?.('next-up');

      const flashInterval = setInterval(() => {
        setIsFlashing((prev) => !prev);
      }, 1000);

      return () => clearInterval(flashInterval);
    } else if (isYourTurn && !hasAlerted) {
      setIsFlashing(false);
      setHasAlerted(true);
      onAudioAlertRef.current?.('your-turn');
    } else if (!isYourTurn && picksUntilYourTurn > 1) {
      // The on-clock flag and the pick sequence can briefly disagree; resetting while still on the
      // clock would re-alert and reset on every render.
      setHasAlerted(false);
      setIsFlashing(false);
    }
  }, [picksUntilYourTurn, isYourTurn, hasAlerted, timerState.phase]);

  // Screen readers hear the clock when the turn starts and as it crosses 30, 10 and 0 seconds,
  // never every tick. A milestone that passed before the turn was observed is not announced.
  const [clockAnnouncement, setClockAnnouncement] = useState('');
  const announcedRef = useRef<{ pick?: number; lastRemaining?: number }>({});
  useEffect(() => {
    if (announcedRef.current.pick !== draftData.currentPick) {
      announcedRef.current = { pick: draftData.currentPick };
      setClockAnnouncement('');
    }
    // Read the synced clock, not timeLeft, which starts at the full pick time before it syncs.
    const remaining = timerState.remainingSeconds;
    const clockRunning =
      timerState.phase === 'LIVE' || (timerState.phase === 'FINALIZING' && remaining === 0);
    if (!clockRunning || !isYourTurn) return;

    const { lastRemaining } = announcedRef.current;
    announcedRef.current = { ...announcedRef.current, lastRemaining: remaining };
    if (lastRemaining === undefined) {
      setClockAnnouncement(
        remaining === 0
          ? `Your turn to pick. ${TIME_UP}`
          : `Your turn to pick. ${formatClock(remaining)} remaining.`
      );
      return;
    }
    const crossed = getCrossedClockMilestone(lastRemaining, remaining);
    if (crossed) setClockAnnouncement(crossed);
    // timeLeft re-runs this each tick; timerState is recomputed every render.
  }, [draftData.currentPick, isYourTurn, timeLeft, timerState.phase]);

  const pickTrainState = useMemo(
    () => toDraftPickTrainStateFromHeaderData({ draftData, yourSlot }),
    [draftData, yourSlot]
  );

  return {
    timeLeft,
    timerState,
    sequence,
    nextUserPick,
    picksUntilYourTurn,
    isFlashing,
    clockAnnouncement,
    pickTrainState,
  };
}
