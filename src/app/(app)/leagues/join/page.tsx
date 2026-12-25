'use client';

import { useEffect, useState, type ReactElement } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CalendarPlus, CheckCircle2, ChevronLeft, KeyRound, UserPlus } from 'lucide-react';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  fieldStyles,
  noTilt,
} from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/utils';

import { useAuth } from '@/contexts/AuthContext';
import { fetchApi } from '@/lib/api';
import { draftCalendarFile } from '@/lib/draftCalendarFile';
import { LEAGUE_CONSTRAINTS } from '@/types/leagues';

// A pasted invite link (/leagues/join?code=...) gives its code; anything else is the code itself.
function normalizeInviteCode(value: string): string {
  const linkCode = /[?&]code=([^&#\s]+)/i.exec(value)?.[1];
  return (linkCode ?? value)
    .replace(/[^a-z0-9]/gi, '')
    .toUpperCase()
    .slice(0, LEAGUE_CONSTRAINTS.code.length);
}

function trimInviteTeamName(value: string): string {
  return value.slice(0, LEAGUE_CONSTRAINTS.teamName.maxLength);
}

function buildJoinReturnPath(code: string, teamName: string): string {
  const params = new URLSearchParams();
  if (code) params.set('code', code);
  if (teamName) params.set('team', teamName);
  const query = params.toString();
  return query ? `/leagues/join?${query}` : '/leagues/join';
}

/** The league to open when the join was refused because this person is already in it. */
function alreadyMemberLeagueId(err: unknown): string | null {
  const body = (err as { body?: { code?: unknown; leagueId?: unknown } | null } | null)?.body;
  return body?.code === 'already-member' && typeof body.leagueId === 'string'
    ? body.leagueId
    : null;
}

export default function JoinLeaguePage(): ReactElement {
  const [code, setCode] = useState('');
  const [teamName, setTeamName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [alreadyIn, setAlreadyIn] = useState<{ leagueId: string; message: string } | null>(null);
  const [joinedLeague, setJoinedLeague] = useState<{
    id: string;
    name: string;
    draftDate?: string;
  } | null>(null);
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const urlCode = searchParams?.get('code');
    const urlTeam = searchParams?.get('team');
    if (urlCode) {
      setCode(normalizeInviteCode(urlCode));
    }
    if (urlTeam) {
      setTeamName(trimInviteTeamName(urlTeam));
    }
  }, [searchParams]);

  const searchCode = normalizeInviteCode(searchParams?.get('code') || '');
  const searchTeamName = trimInviteTeamName(searchParams?.get('team') || '');
  const returnPath = buildJoinReturnPath(code || searchCode, teamName || searchTeamName);
  const loginHref = `/login?next=${encodeURIComponent(returnPath)}`;
  const registerHref = `/register?next=${encodeURIComponent(returnPath)}`;

  const handleJoinLeague = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user) {
      setError('You must be logged in to join a league.');
      return;
    }

    if (!code.trim()) {
      setError('Enter a league code.');
      return;
    }

    setLoading(true);
    setError('');
    setAlreadyIn(null);

    try {
      const result = await fetchApi('leagues/join', {
        method: 'POST',
        body: JSON.stringify({
          code: normalizeInviteCode(code),
          teamName: teamName.trim() || undefined,
        }),
        headers: {
          'Content-Type': 'application/json',
        },
      });

      setJoinedLeague(result.data.league);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to join league.';
      const leagueId = alreadyMemberLeagueId(err);
      if (leagueId) setAlreadyIn({ leagueId, message });
      else setError(message);
    } finally {
      setLoading(false);
    }
  };

  const handleAddToCalendar = () => {
    if (!joinedLeague?.draftDate) return;
    const { filename, contents } = draftCalendarFile({
      id: joinedLeague.id,
      name: joinedLeague.name,
      draftDate: joinedLeague.draftDate,
    });
    const url = URL.createObjectURL(new Blob([contents], { type: 'text/calendar;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (authLoading && !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-muted px-4 py-10">
        <Spinner label="Checking your sign-in" />
      </div>
    );
  }

  if (!user) {
    const activeInviteCode = code || searchCode;
    return (
      <div className="min-h-screen bg-muted px-4 py-10 text-foreground">
        <section className="mx-auto max-w-md rounded-cut border-2 border-foreground bg-card p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-cut bg-accent text-brand-bar">
            <UserPlus className="h-5 w-5" aria-hidden="true" />
          </div>
          <h1 className="heading-page mt-4">Join league</h1>
          {activeInviteCode ? (
            <p className={cn(badgeStyles({ tone: 'neutral', size: 'md', caps: false }), 'mt-3')}>
              <span>Invite code</span>
              <span className="font-mono tracking-[0.15em]">{activeInviteCode}</span>
            </p>
          ) : null}
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Sign in or create an account to accept an invite code and attach your team to a league.
          </p>
          <div className="mt-5 flex flex-col gap-3">
            <Link
              href={loginHref}
              className={cn(buttonStyles({ variant: 'primary', className: 'w-full' }), noTilt)}
            >
              Log in
            </Link>
            <Link href={registerHref} className={cn(buttonStyles({ className: 'w-full' }), noTilt)}>
              Create account
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (joinedLeague) {
    return (
      <div className="min-h-screen bg-muted px-4 py-10 text-foreground">
        <section className="mx-auto max-w-lg rounded-cut border-2 border-foreground bg-card p-6 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-cut bg-success-soft text-success">
            <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="heading-section mt-4 break-words">Joined {joinedLeague.name}</h1>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Your team is connected. Continue to the league or save the draft time to your calendar.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            {joinedLeague.draftDate && (
              <button type="button" onClick={handleAddToCalendar} className={buttonStyles()}>
                <CalendarPlus className="size-5" aria-hidden="true" />
                Add draft to calendar
              </button>
            )}
            <button
              type="button"
              onClick={() => router.push(`/leagues/${joinedLeague.id}`)}
              className={buttonStyles({ variant: 'primary' })}
            >
              Go to league
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted text-foreground">
      <div className="mx-auto grid w-full max-w-[1180px] gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:px-8">
        <section className="min-w-0">
          <button
            type="button"
            onClick={() => router.push('/dashboard#leagues')}
            className={buttonStyles({ size: 'sm' })}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            Back to dashboard
          </button>

          <header className="mt-6">
            <p className="text-xs font-semibold text-muted-foreground">Invite access</p>
            <h1 className="heading-page mt-2 text-foreground">Join league</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
              Enter the commissioner invite code and choose the team name managers will see in the
              league room.
            </p>
          </header>

          <form onSubmit={handleJoinLeague} className="mt-8 space-y-6">
            <div>
              <label htmlFor="code" className="text-sm font-semibold text-foreground">
                League code
              </label>
              <input
                id="code"
                type="text"
                value={code}
                onChange={(e) => {
                  setCode(normalizeInviteCode(e.target.value));
                  if (error) setError('');
                  if (alreadyIn) setAlreadyIn(null);
                }}
                placeholder="ABCD1234"
                autoComplete="off"
                autoCapitalize="characters"
                autoCorrect="off"
                spellCheck={false}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'code-hint join-league-error' : 'code-hint'}
                className={cn(
                  fieldStyles(),
                  'mt-2 h-12 text-center font-mono text-lg font-semibold tracking-[0.2em] placeholder:tracking-normal',
                  error && 'border-destructive'
                )}
                disabled={loading}
                required
              />
              <p id="code-hint" className="mt-2 text-sm text-muted-foreground">
                Type the 8-character code or paste the invite link your commissioner sent.
              </p>
            </div>

            <div>
              <label htmlFor="teamName" className="text-sm font-semibold text-foreground">
                Team name
              </label>
              <input
                id="teamName"
                type="text"
                value={teamName}
                onChange={(e) => setTeamName(e.target.value)}
                placeholder="My Statly Team"
                maxLength={LEAGUE_CONSTRAINTS.teamName.maxLength}
                autoComplete="off"
                autoCorrect="off"
                aria-describedby="teamName-hint"
                className={cn(fieldStyles(), 'mt-2 font-medium')}
                disabled={loading}
              />
              <p id="teamName-hint" className="mt-2 text-sm text-muted-foreground">
                Leave blank to use an automatically generated team name.
              </p>
            </div>

            {error && (
              <div
                id="join-league-error"
                role="alert"
                className={cn(alertStyles({ tone: 'error' }), 'px-4 py-3 text-sm font-medium')}
              >
                {error}
              </div>
            )}

            {alreadyIn && (
              <div
                role="alert"
                className={cn(
                  alertStyles({ tone: 'info' }),
                  'flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm font-medium'
                )}
              >
                {alreadyIn.message}
                <Link href={`/leagues/${alreadyIn.leagueId}`} className={buttonStyles()}>
                  Open league
                </Link>
              </div>
            )}

            <button
              type="submit"
              disabled={loading || code.length !== LEAGUE_CONSTRAINTS.code.length}
              className={cn(buttonStyles({ variant: 'primary', className: 'w-full' }), noTilt)}
            >
              {loading && <Spinner size="sm" inherit />}
              {loading ? 'Joining league' : 'Join league'}
            </button>
          </form>
        </section>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <section
            aria-labelledby="invite-code-title"
            className="rounded-cut border border-border bg-card p-5"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-cut bg-accent text-brand-bar">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 id="invite-code-title" className="heading-card mt-4 text-foreground">
              Invite code
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Codes are issued by league commissioners and can include letters or numbers.
            </p>
          </section>

          <div className="rounded-cut border border-border bg-card p-5">
            <p className="text-sm leading-6 text-muted-foreground">
              Need to run your own competition?
            </p>
            <Link
              href="/leagues/new"
              className={cn(buttonStyles({ className: 'mt-4 w-full' }), noTilt)}
            >
              Create a league
            </Link>
          </div>
        </aside>
      </div>
    </div>
  );
}
