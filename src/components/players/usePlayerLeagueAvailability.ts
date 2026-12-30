'use client';

import { useEffect, useMemo, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { authenticatedFetch } from '@/lib/authenticatedFetch';

export type AvailabilityStatus = 'owned' | 'your-roster' | 'waiver' | 'free-agent' | 'closed';
export type AvailabilityActionType = 'trade' | 'waiver' | 'add' | 'roster' | 'league';

export interface PlayerLeagueAvailability {
  leagueId: string;
  leagueName: string;
  teamName: string;
  timeZone?: string;
  status: AvailabilityStatus;
  statusLabel: string;
  statusDetail?: string;
  owner?: {
    memberId: string;
    userId: string;
    teamName: string;
    isCurrentUser: boolean;
  };
  waiver?: {
    processingAt?: string;
    pendingClaims: number;
  };
  action: {
    type: AvailabilityActionType;
    label: string;
    href: string;
  };
}

interface AvailabilityResponse {
  success: true;
  data: {
    playerId: string;
    leagues: PlayerLeagueAvailability[];
    generatedAt: string;
  };
}

/** A player the add route says the manager could drop to make room (ROSTER_FULL). */
export interface DropCandidate {
  playerId: string;
  name: string;
  position: string | null;
  club: string | null;
}

export interface DropChoice {
  leagueId: string;
  candidates: DropCandidate[];
  selectedPlayerId: string | null;
}

function readDropCandidates(error: unknown): DropCandidate[] | null {
  const candidates = (error as { details?: { dropCandidates?: unknown } } | undefined)?.details
    ?.dropCandidates;
  if (!Array.isArray(candidates)) return null;
  return candidates.filter(
    (candidate): candidate is DropCandidate =>
      typeof candidate === 'object' &&
      candidate !== null &&
      typeof (candidate as { playerId?: unknown }).playerId === 'string' &&
      typeof (candidate as { name?: unknown }).name === 'string'
  );
}

function isAvailabilityResponse(value: unknown): value is AvailabilityResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { success?: unknown }).success === true &&
    typeof (value as { data?: unknown }).data === 'object' &&
    Array.isArray((value as { data: { leagues?: unknown } }).data.leagues)
  );
}

export function usePlayerLeagueAvailability(playerId: string) {
  const { user, loading: authLoading } = useAuth();
  const [rows, setRows] = useState<PlayerLeagueAvailability[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingActionLeagueId, setPendingActionLeagueId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [dropChoice, setDropChoice] = useState<DropChoice | null>(null);
  const isSignedOut = !authLoading && !user?.uid;

  useEffect(() => {
    let mounted = true;
    const controller = new AbortController();

    async function loadAvailability() {
      if (authLoading) return;

      if (!user?.uid) {
        setLoading(false);
        setRows([]);
        return;
      }

      try {
        setLoading(true);
        setError(null);
        const response = await authenticatedFetch(
          `/api/players/${encodeURIComponent(playerId)}/availability`,
          { signal: controller.signal },
          user.uid
        );
        const body = (await response.json()) as unknown;

        if (!response.ok) {
          const message =
            typeof (body as { error?: unknown })?.error === 'string'
              ? ((body as { error: string }).error as string)
              : 'Failed to load league availability.';
          throw new Error(message);
        }

        if (!isAvailabilityResponse(body)) {
          throw new Error('Unexpected availability response.');
        }

        if (mounted) setRows(body.data.leagues);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (mounted) setError(err instanceof Error ? err.message : 'Failed to load availability.');
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void loadAvailability();

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [authLoading, playerId, user?.uid]);

  const refreshAvailability = async () => {
    if (!user?.uid) return;
    const response = await authenticatedFetch(
      `/api/players/${encodeURIComponent(playerId)}/availability`,
      {},
      user.uid
    );
    const body = (await response.json()) as unknown;
    if (!response.ok || !isAvailabilityResponse(body)) {
      throw new Error('Failed to refresh availability.');
    }
    setRows(body.data.leagues);
  };

  /** Adds the player; with `drop`, the server drops that player in the same transaction. */
  const handleAddPlayer = async (row: PlayerLeagueAvailability, drop?: DropCandidate) => {
    if (!user?.uid) return;

    try {
      setPendingActionLeagueId(row.leagueId);
      setActionMessage(null);
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(row.leagueId)}/roster/add`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(drop ? { playerId, dropPlayerId: drop.playerId } : { playerId }),
        },
        user.uid
      );
      const body = (await response.json().catch(() => ({}))) as unknown;

      if (!response.ok) {
        // The add route answers { error: { message, code } }; show its reason, not a generic one.
        const errPayload = (body as { error?: unknown })?.error;
        const reason =
          typeof errPayload === 'string'
            ? errPayload
            : (errPayload as { message?: unknown } | undefined)?.message;
        // A full roster comes with the players the manager could drop: let him choose one.
        const candidates =
          (errPayload as { code?: unknown } | undefined)?.code === 'ROSTER_FULL'
            ? readDropCandidates(errPayload)
            : null;
        if (candidates) {
          setDropChoice({ leagueId: row.leagueId, candidates, selectedPlayerId: null });
        }
        throw new Error(typeof reason === 'string' && reason ? reason : 'Failed to add player.');
      }

      setDropChoice(null);
      // Say only what the server reports it committed.
      const dropped = (body as { data?: { dropped?: { playerId?: unknown } | null } })?.data
        ?.dropped;
      await refreshAvailability().catch(() => undefined);
      setActionMessage(
        drop && dropped?.playerId
          ? `Added to ${row.teamName}. ${drop.name} dropped to waivers.`
          : `Added to ${row.teamName}.`
      );
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'Failed to add player.');
    } finally {
      setPendingActionLeagueId(null);
    }
  };

  const summary = useMemo(() => {
    const addable = rows.filter((row) => row.status === 'free-agent').length;
    const waiver = rows.filter((row) => row.status === 'waiver').length;
    const closed = rows.filter((row) => row.status === 'closed').length;
    const owned = rows.length - addable - waiver - closed;
    return { addable, waiver, owned, closed, total: rows.length };
  }, [rows]);

  return {
    authLoading,
    rows,
    loading,
    error,
    pendingActionLeagueId,
    actionMessage,
    dropChoice,
    setDropChoice,
    isSignedOut,
    summary,
    handleAddPlayer,
  };
}
