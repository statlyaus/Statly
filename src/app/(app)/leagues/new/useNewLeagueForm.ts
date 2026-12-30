'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import type { FlushedMigrationPasteResult } from '@/components/league/setup/LeagueMigrationImportSection';
import { useAuth } from '@/contexts/AuthContext';
import { fetchApi } from '@/lib/api';
import { resolveDraftSchedule, type DraftScheduleValue } from '@/lib/draftSchedule';
import { normalizeCreateLeagueResponse } from '@/lib/leagues/createLeagueResponse';
import { getBrowserTimeZone, isValidTimeZone } from '@/lib/timezone';
import { REAL_DATA_NINE_CATEGORY_PRESET, type FantasyCategoryKey } from '@/types/fantasyCategories';
import {
  LEAGUE_CONSTRAINTS,
  type CategoryDirection,
  type LeagueFormat,
  type MigrationSlotInput,
} from '@/types/leagues';

export const NEW_LEAGUE_TEAM_COUNTS = [8, 10, 12, 14, 16, 18] as const;
export const NEW_LEAGUE_SCORING_FORMAT = 'nine-category';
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

/**
 * A 4xx carries the server's own message. Anything else may have come after the league was saved,
 * and a second try would make a second league.
 */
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
  return 'We could not confirm that your league was created. Look for it on your dashboard before you try again.';
}

function resolveSuggestedTeamCount(
  suggestedCount: number,
  current: number,
  hasManualTeamCount: boolean
): number {
  const nextOption =
    NEW_LEAGUE_TEAM_COUNTS.find((option) => option >= suggestedCount) ??
    Math.max(...NEW_LEAGUE_TEAM_COUNTS);
  return !hasManualTeamCount || nextOption > current ? nextOption : current;
}

export function useNewLeagueForm() {
  const [leagueName, setLeagueName] = useState('');
  const [teamCount, setTeamCount] = useState(12);
  const [draftSchedule, setDraftSchedule] = useState<DraftScheduleValue>({
    date: '',
    time: '',
    timeZone: 'UTC',
  });
  const [draftType, setDraftType] = useState('snake');
  const [pickOrder, setPickOrder] = useState('random');
  const [keeperCount, setKeeperCount] = useState(0);
  const [leagueFormat, setLeagueFormat] = useState<LeagueFormat>('STANDARD');
  const [categories, setCategories] = useState<FantasyCategoryKey[]>([
    ...REAL_DATA_NINE_CATEGORY_PRESET,
  ]);
  const [categoryDirections, setCategoryDirections] = useState<
    Partial<Record<FantasyCategoryKey, CategoryDirection>>
  >({});
  const [ownerTeamName, setOwnerTeamName] = useState<string | undefined>(undefined);
  const [migrationSlots, setMigrationSlots] = useState<MigrationSlotInput[]>([]);
  const [isImportingMigration, setIsImportingMigration] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasTouchedLeagueName, setHasTouchedLeagueName] = useState(false);
  const [hasAttemptedSubmit, setHasAttemptedSubmit] = useState(false);
  const [validationIssue, setValidationIssue] = useState<'leagueName' | 'draftSchedule' | null>(
    null
  );
  const formRef = useRef<HTMLFormElement>(null);
  const leagueNameInputRef = useRef<HTMLInputElement>(null);
  const hasManualTeamCountRef = useRef(false);
  const migrationFlushRef = useRef<(() => FlushedMigrationPasteResult) | null>(null);
  // Set at once, so a second click before the button redraws cannot create a second league.
  const submittingRef = useRef(false);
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

  const handleScoringCategoriesChange = (next: {
    categories: FantasyCategoryKey[];
    categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  }) => {
    setCategories(next.categories);
    setCategoryDirections(next.categoryDirections);
  };

  const handleMigrationImportChange = (next: {
    ownerTeamName?: string;
    migrationSlots: MigrationSlotInput[];
  }) => {
    setOwnerTeamName(next.ownerTeamName);
    setMigrationSlots(next.migrationSlots);
  };

  const handleTeamCountChange = (nextCount: number) => {
    hasManualTeamCountRef.current = true;
    setTeamCount(nextCount);
  };

  const handleSuggestedTeamCount = (suggestedCount: number) => {
    setTeamCount((current) =>
      resolveSuggestedTeamCount(suggestedCount, current, hasManualTeamCountRef.current)
    );
  };

  const handleSuggestedLeagueName = (suggestedName: string) => {
    const trimmed = suggestedName.trim();
    if (!trimmed) return;
    setLeagueName((current) => {
      if (current.trim()) return current;
      if (!getLeagueNameError(trimmed)) {
        setValidationIssue((issue) => (issue === 'leagueName' ? null : issue));
      }
      return trimmed;
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submittingRef.current || isImportingMigration) return;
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

    // A paste nobody pressed Import teams on is read now, so its teams are not dropped.
    const flushed = migrationFlushRef.current?.();
    if (flushed?.status === 'invalid') {
      const details = formRef.current?.querySelector('details');
      if (details) details.open = true;
      details?.querySelector('textarea')?.focus();
      return;
    }
    const effectiveTeamCount =
      flushed?.status === 'applied' && flushed.suggestedTeamCount
        ? resolveSuggestedTeamCount(
            flushed.suggestedTeamCount,
            teamCount,
            hasManualTeamCountRef.current
          )
        : teamCount;
    const effectiveOwnerTeamName =
      flushed?.status === 'applied' ? flushed.ownerTeamName : ownerTeamName;
    const effectiveMigrationSlots =
      flushed?.status === 'applied' ? flushed.migrationSlots : migrationSlots;

    setValidationIssue(null);
    submittingRef.current = true;
    setIsLoading(true);

    try {
      const response = await fetchApi('leagues', {
        method: 'POST',
        body: JSON.stringify({
          name: leagueName.trim(),
          maxTeams: effectiveTeamCount,
          privacy: 'private',
          scoringFormat: NEW_LEAGUE_SCORING_FORMAT,
          categories,
          categoryDirections,
          ...(effectiveOwnerTeamName ? { ownerTeamName: effectiveOwnerTeamName } : {}),
          ...(effectiveMigrationSlots.length > 0
            ? { migrationSlots: effectiveMigrationSlots }
            : {}),
          draftDate:
            scheduleResolution.status === 'valid'
              ? scheduleResolution.instant.toISOString()
              : undefined,
          timeZone: draftSchedule.timeZone,
          draftType,
          pickOrder,
          ...(keeperCount > 0 ? { keeperCount } : {}),
          leagueFormat,
        }),
      });
      const createdLeague = normalizeCreateLeagueResponse(response);
      // The form stays locked until the league's page replaces it.
      router.push(`/leagues/${createdLeague.id}`);
    } catch (err) {
      setError(getCreateLeagueErrorMessage(err));
      console.error(err);
      submittingRef.current = false;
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
    handleTeamCountChange,
    migrationFlushRef,
    draftSchedule,
    draftType,
    setDraftType,
    pickOrder,
    setPickOrder,
    keeperCount,
    setKeeperCount,
    leagueFormat,
    setLeagueFormat,
    categories,
    categoryDirections,
    handleScoringCategoriesChange,
    ownerTeamName,
    migrationSlots,
    handleMigrationImportChange,
    handleSuggestedTeamCount,
    handleSuggestedLeagueName,
    isImportingMigration,
    setIsImportingMigration,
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
