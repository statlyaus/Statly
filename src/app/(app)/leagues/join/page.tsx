'use client';

import { useEffect, useState, type ReactElement } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CalendarPlus, CheckCircle2, ChevronLeft, KeyRound, UserPlus } from 'lucide-react';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  chipStyles,
  fieldStyles,
  noTilt,
} from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/utils';

import { useAuth } from '@/contexts/AuthContext';
import { fetchApi } from '@/lib/api';
import { draftCalendarFile } from '@/lib/draftCalendarFile';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import {
  LEAGUE_CONSTRAINTS,
  type CategoryDirection,
  type MigrationSlotSummary,
} from '@/types/leagues';

interface InvitePreviewData {
  leagueName: string;
  inviteCode: string;
  maxTeams: number;
  memberCount: number;
  openSpots: number;
  joinStatus: 'open' | 'full' | 'draft_started' | 'competition_published';
  scoringMode: 'H2H_EACH_CATEGORY' | 'H2H_MOST_CATEGORIES';
  categories: FantasyCategoryKey[];
  categoryDirections: Record<FantasyCategoryKey, CategoryDirection>;
  presetName: string | null;
  presetTagline: string | null;
  draftDate: string | null;
  timeZone: string;
  slots: MigrationSlotSummary[];
}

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

function buildJoinReturnPath(code: string, teamName: string, slotId?: string): string {
  const params = new URLSearchParams();
  if (code) params.set('code', code);
  if (teamName) params.set('team', teamName);
  if (slotId) params.set('slot', slotId);
  const query = params.toString();
  return query ? `/leagues/join?${query}` : '/leagues/join';
}

/** The league to open when the join was refused because this person is already in it. */
function alreadyMemberLeagueId(err: unknown): string {
  const body = (err as { body?: { code?: unknown; leagueId?: unknown } | null } | null)?.body;
  return body?.code === 'already-member' && typeof body.leagueId === 'string' ? body.leagueId : '';
}

function legacyBadgeLabel(badge: MigrationSlotSummary['legacyBadge']): string | null {
  if (badge === 'REIGNING_PREMIER') return 'Reigning premier';
  if (badge === 'WOODEN_SPOON') return 'Wooden spoon';
  return null;
}

function closedStatusMessage(status: InvitePreviewData['joinStatus']): string | null {
  if (status === 'full') return 'All team spots in this league have been claimed.';
  if (status === 'draft_started') return 'This league has already started its draft.';
  if (status === 'competition_published') {
    return "This league's season fixtures are already set, so it isn't taking new teams.";
  }
  return null;
}

function LeagueInvitePreviewSection({
  preview,
  selectedSlotId,
  disabled,
  onSelectSlot,
}: {
  preview: InvitePreviewData;
  selectedSlotId: string;
  disabled?: boolean;
  onSelectSlot: (slot: MigrationSlotSummary) => void;
}): ReactElement {
  const closedReason = closedStatusMessage(preview.joinStatus);
  const categoryList = preview.categories
    .map((key) => {
      const cat = FANTASY_CATEGORIES[key];
      const short = cat?.shortLabel ?? cat?.label ?? key;
      return preview.categoryDirections[key] === 'LOW_WINS' ? `${short} (Low)` : short;
    })
    .join(' · ');

  return (
    <div className="space-y-5 border-b border-border pb-6 text-left">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-muted-foreground">League invite preview</p>
          <h2 className="heading-section mt-1 text-foreground">{preview.leagueName}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {preview.memberCount} of {preview.maxTeams} teams joined ·{' '}
            {preview.presetName
              ? `${preview.presetName} 9-cat`
              : `${preview.categories.length}-category H2H`}
          </p>
        </div>
        <span className={badgeStyles({ tone: closedReason ? 'warning' : 'brand', size: 'sm' })}>
          {closedReason ? 'Closed' : `${preview.openSpots} open`}
        </span>
      </div>

      {closedReason && (
        <div role="note" className={cn(alertStyles({ tone: 'outage' }), 'p-3 text-sm')}>
          {closedReason}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="border border-border bg-background p-3">
          <p className="text-xs font-semibold text-muted-foreground">1. Points to categories</p>
          <p className="mt-1 text-sm font-semibold text-foreground">9 mini-battles each week</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            {preview.scoringMode === 'H2H_MOST_CATEGORIES'
              ? 'Win more stat categories than your opponent each round to bank the matchup win.'
              : 'Every category win, loss, or draw counts directly on your season ladder.'}
          </p>
        </div>

        <div className="border border-border bg-background p-3">
          <p className="text-xs font-semibold text-muted-foreground">2. Every AFL line matters</p>
          <p className="mt-1 text-sm font-semibold text-foreground">
            {preview.presetName ?? 'Custom category balance'}
          </p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">{categoryList}</p>
        </div>

        <div className="border border-border bg-background p-3">
          <p className="text-xs font-semibold text-muted-foreground">3. Live Sunday tension</p>
          <p className="mt-1 text-sm font-semibold text-foreground">Flip matchups on the siren</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Key forwards, intercept backs, and two-way tacklers swing close categories right to the
            final game.
          </p>
        </div>
      </div>

      {preview.slots.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">Claim your pre-loaded team</h3>
            <p className="text-xs text-muted-foreground">Tap your team name below to reserve it</p>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            {preview.slots.map((slot) => {
              const isClaimed = slot.status === 'CLAIMED';
              const isSelected = selectedSlotId === slot.id && !isClaimed;
              const badge = legacyBadgeLabel(slot.legacyBadge);

              if (isClaimed) {
                return (
                  <div
                    key={slot.id}
                    className="flex min-h-11 items-center justify-between gap-2 border border-border bg-muted px-3 py-2 text-sm text-muted-foreground"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{slot.teamName}</p>
                      {slot.placeholderCoach && (
                        <p className="truncate text-xs">Coach: {slot.placeholderCoach}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {badge && (
                        <span className={badgeStyles({ tone: 'neutral', size: 'xs' })}>
                          {badge}
                        </span>
                      )}
                      <span className={badgeStyles({ tone: 'neutral', size: 'xs' })}>Claimed</span>
                    </div>
                  </div>
                );
              }

              return (
                <button
                  key={slot.id}
                  type="button"
                  disabled={disabled || Boolean(closedReason)}
                  aria-pressed={isSelected}
                  aria-label={`Claim ${slot.teamName}`}
                  onClick={() => onSelectSlot(slot)}
                  className={cn(
                    chipStyles({ picked: isSelected }),
                    'h-auto w-full justify-between py-2.5 text-left'
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{slot.teamName}</span>
                    {slot.placeholderCoach && (
                      <span className="block truncate text-xs font-normal opacity-80">
                        Coach: {slot.placeholderCoach}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {badge && (
                      <span className={badgeStyles({ tone: 'neutral', size: 'xs' })}>{badge}</span>
                    )}
                    <span className="text-xs font-bold">{isSelected ? 'Selected' : 'Claim'}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function JoinLeaguePage(): ReactElement {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [code, setCode] = useState(() => normalizeInviteCode(searchParams?.get('code') || ''));
  const [teamName, setTeamName] = useState(() =>
    trimInviteTeamName(searchParams?.get('team') || '')
  );
  const [selectedSlotId, setSelectedSlotId] = useState(() =>
    (searchParams?.get('slot') || '').trim()
  );
  const [preview, setPreview] = useState<InvitePreviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [alreadyIn, setAlreadyIn] = useState<{ leagueId: string; message: string } | null>(null);
  const [joinedLeague, setJoinedLeague] = useState<{
    id: string;
    name: string;
    draftDate?: string;
  } | null>(null);

  useEffect(() => {
    const urlCode = searchParams?.get('code');
    const urlTeam = searchParams?.get('team');
    const urlSlot = searchParams?.get('slot');
    if (urlCode !== null && urlCode !== undefined) {
      setCode(normalizeInviteCode(urlCode));
    }
    if (urlTeam !== null && urlTeam !== undefined) {
      setTeamName(trimInviteTeamName(urlTeam));
    }
    if (urlSlot !== null && urlSlot !== undefined) {
      setSelectedSlotId(urlSlot.trim());
    }
  }, [searchParams]);

  const activeInviteCode = code;

  useEffect(() => {
    if (activeInviteCode.length !== LEAGUE_CONSTRAINTS.code.length) {
      setPreview(null);
      return;
    }
    if (typeof globalThis.fetch !== 'function') return;

    let cancelled = false;
    const controller = new AbortController();

    async function loadPreview() {
      try {
        const response = await globalThis.fetch(
          `/api/leagues/invite/${encodeURIComponent(activeInviteCode)}`,
          { signal: controller.signal }
        );
        if (!response || !response.ok) {
          if (!cancelled) setPreview(null);
          return;
        }
        const payload = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: InvitePreviewData;
        } | null;
        if (!cancelled) {
          const loaded = payload?.success && payload.data ? payload.data : null;
          setPreview(loaded);
          if (loaded) {
            setSelectedSlotId((current) => {
              if (!current) return '';
              const matchingUnclaimed = loaded.slots.some(
                (slot) => slot.id === current && slot.status === 'UNCLAIMED'
              );
              return matchingUnclaimed ? current : '';
            });
          }
        }
      } catch {
        if (!cancelled) setPreview(null);
      }
    }

    void loadPreview();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [activeInviteCode]);

  const returnPath = buildJoinReturnPath(activeInviteCode, teamName, selectedSlotId || undefined);
  const loginHref = `/login?next=${encodeURIComponent(returnPath)}`;
  const registerHref = `/register?next=${encodeURIComponent(returnPath)}`;

  const handleSelectSlot = (slot: MigrationSlotSummary) => {
    if (selectedSlotId === slot.id) {
      setSelectedSlotId('');
      return;
    }
    setSelectedSlotId(slot.id);
    setTeamName(trimInviteTeamName(slot.teamName));
    if (error) setError('');
  };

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
          ...(selectedSlotId ? { migrationSlotId: selectedSlotId } : {}),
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
    return (
      <div className="min-h-screen bg-muted px-4 py-10 text-foreground">
        <section
          className={cn(
            'mx-auto rounded-cut border-2 border-foreground bg-card p-6',
            preview ? 'max-w-2xl' : 'max-w-md text-center'
          )}
        >
          {preview ? (
            <LeagueInvitePreviewSection
              preview={preview}
              selectedSlotId={selectedSlotId}
              onSelectSlot={handleSelectSlot}
            />
          ) : null}

          <div className={cn(preview && 'mt-6 text-center')}>
            {!preview && (
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-cut bg-accent text-brand-bar">
                <UserPlus className="h-5 w-5" aria-hidden="true" />
              </div>
            )}
            <h1 className="heading-page mt-4">Join league</h1>
            {activeInviteCode ? (
              <p className={cn(badgeStyles({ tone: 'neutral', size: 'md', caps: false }), 'mt-3')}>
                <span>Invite code</span>
                <span className="font-mono tracking-[0.15em]">{activeInviteCode}</span>
              </p>
            ) : null}
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {selectedSlotId && teamName
                ? `Sign in or create an account to claim ${teamName}.`
                : 'Sign in or create an account to accept an invite code and attach your team to a league.'}
            </p>
            <div className="mx-auto mt-5 flex max-w-md flex-col gap-3">
              <Link
                href={loginHref}
                className={cn(buttonStyles({ variant: 'primary', className: 'w-full' }), noTilt)}
              >
                Log in
              </Link>
              <Link
                href={registerHref}
                className={cn(buttonStyles({ className: 'w-full' }), noTilt)}
              >
                Create account
              </Link>
            </div>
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

          {preview ? (
            <div className="mt-6 border border-border bg-card p-5">
              <LeagueInvitePreviewSection
                preview={preview}
                selectedSlotId={selectedSlotId}
                disabled={loading}
                onSelectSlot={handleSelectSlot}
              />
            </div>
          ) : null}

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
                  setSelectedSlotId('');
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
                {selectedSlotId
                  ? 'Claiming your selected pre-loaded team (edit to rename, or tap the team card again to unselect).'
                  : 'Leave blank to use an automatically generated team name.'}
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
