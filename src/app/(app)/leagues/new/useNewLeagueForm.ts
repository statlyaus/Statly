'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { useAuth } from '@/contexts/AuthContext';
import { fetchApi } from '@/lib/api';
import { resolveDraftSchedule, type DraftScheduleValue } from '@/lib/draftSchedule';
import { normalizeCreateLeagueResponse } from '@/lib/leagues/createLeagueResponse';
import { getBrowserTimeZone, isValidTimeZone } from '@/lib/timezone';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';
import { LEAGUE_CONSTRAINTS, type LeagueFormat } from '@/types/leagues';

export const NEW_LEAGUE_TEAM_COUNTS = [8, 10, 12, 14, 16, 18] as const;
export const LEAGUE_NAME_MAX_LENGTH = LEAGUE_CONSTRAINTS.name.maxLength;

export function getLeagueNameError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return 'Enter a league name.';
  if (trimmed.length < 3) return 'League name must be at least 3 characters.';
  if (trimmed.length > LEAGUE_NAME_MAX_LENGTH) {
    return `League name must be ${LEAGUE_NAME_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

/** A 4xx carries the server's validation message; anything else gets the generic retry prompt. */
function getCreateLeagueErrorMessage(err: unknown): string {
  const status = (err as { status?: unknown } | null)?.status;
  if (
    err instanceof Error &&
    err.message &&
    typeof status === 'number' &&
    status >= 400 &&
    status < 500
  ) {
    return err.message;
  }
  return 'Failed to create league. Please try again.';
}

export function useNewLeagueForm() {
  const [leagueName, setLeagueName] = useState('');
  const [teamCount, setTeamCount] = useState(12);
  const [scoringFormat, setScoringFormat] = useState('nine-category');
  const [draftSchedule, setDraftSchedule] = useState<DraftScheduleValue>({
    date: '',
    time: '',
    timeZone: 'UTC',
  });
  const [draftType, setDraftType] = useState('snake');
  const [pickOrder, setPickOrder] = useState('random');
  const [leagueFormat, setLeagueFormat] = useState<LeagueFormat>('STANDARD');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasTouchedLeagueName, setHasTouchedLeagueName] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [validationIssue, setValidationIssue] = useState<'leagueName' | 'draftSchedule' | null>(
    null
  );
  const formRef = useRef<HTMLFormElement>(null);
  const leagueNameInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { user } = useAuth();

  const leagueNameError = getLeagueNameError(leagueName);
  const visibleLeagueNameError =
    hasTouchedLeagueName || hasAttemptedSubmit ? leagueNameError : null;

  useEffect(() => {
    const browserTimeZone = getBrowserTimeZone();
    if (isValidTimeZone(browserTimeZone)) {
      setDraftSchedule((current) => ({ ...current, timeZone: browserTimeZone }));
    }
  }, []);

  const handleLeagueNameChange = (nextName: string) => {
    setLeagueName(nextName);
    if (validationIssue === 'leagueName' && !getLeagueNameError(nextName)) {
      setValidationIssue(null);
    }
  };

  const handleDraftScheduleChange = (nextSchedule: DraftScheduleValue) => {
    setDraftSchedule(nextSchedule);
    if (
      validationIssue === 'draftSchedule' &&
      resolveDraftSchedule(nextSchedule).status !== 'invalid'
    ) {
      setValidationIssue(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setHasAttemptedSubmit(true);
    setError(null);

    if (!user) {
      setError('You must be logged in to create a league.');
      return;
    }

    if (leagueNameError) {
      setValidationIssue('leagueName');
      leagueNameInputRef.current?.focus();
      return;
    }

    const scheduleResolution = resolveDraftSchedule(draftSchedule);
    if (scheduleResolution.status === 'invalid') {
      setValidationIssue('draftSchedule');
      formRef.current
        ?.querySelector<HTMLElement>('input[aria-invalid="true"], select[aria-invalid="true"]')
        ?.focus();
      return;
    }

    setValidationIssue(null);
    setIsLoading(true);

    try {
      const response = await fetchApi('leagues', {
        method: 'POST',
        body: JSON.stringify({
          name: leagueName.trim(),
          maxTeams: teamCount,
          privacy: 'private',
          scoringFormat,
          categories: [...REAL_DATA_NINE_CATEGORY_PRESET],
          draftDate:
            scheduleResolution.status === 'valid'
              ? scheduleResolution.instant.toISOString()
              : undefined,
          timeZone: draftSchedule.timeZone,
          draftType,
          pickOrder,
          leagueFormat,
        }),
      });
      const createdLeague = normalizeCreateLeagueResponse(response);
      router.push(`/leagues/${createdLeague.id}`);
    } catch (err) {
      setError(getCreateLeagueErrorMessage(err));
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  return {
    router,
    formRef,
    leagueNameInputRef,
    leagueName,
    teamCount,
    setTeamCount,
    scoringFormat,
    setScoringFormat,
    draftSchedule,
    draftType,
    setDraftType,
    pickOrder,
    setPickOrder,
    leagueFormat,
    setLeagueFormat,
    isLoading,
    error,
    validationIssue,
    visibleLeagueNameError,
    setHasTouchedLeagueName,
    handleLeagueNameChange,
    handleDraftScheduleChange,
    handleSubmit,
  };
}
