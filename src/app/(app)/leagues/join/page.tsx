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
import { LEAGUE_FORMAT_OPTIONS } from '@/lib/leagueFormatOptions';
import { formatLeagueTime } from '@/lib/leagueTime';
import { draftCalendarFile } from '@/lib/draftCalendarFile';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import {
  LEAGUE_CONSTRAINTS,
  type CategoryDirection,
  type LeagueFormat,
  type LeagueScoringMode,
  type MigrationSlotSummary,
} from '@/types/leagues';

interface InvitePreviewData {
  leagueName: string;
  inviteCode: string;
  maxTeams: number;
  memberCount: number;
  openSpots: number;
  joinStatus: 'open' | 'full' | 'draft_started' | 'competition_published';
  scoringMode: LeagueScoringMode;
  leagueFormat: LeagueFormat;
  categories: FantasyCategoryKey[];
  categoryDirections: Record<FantasyCategoryKey, CategoryDirection>;
  presetName: string | null;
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

function formatSlotTeamLabel(
  slot: Pick<MigrationSlotSummary, 'teamName' | 'prevFinishRank'>
): string {
  return typeof slot.prevFinishRank === 'number'
    ? `#${slot.prevFinishRank} ${slot.teamName}`
    : slot.teamName;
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
      const { label } = FANTASY_CATEGORIES[key];
      return preview.categoryDirections[key] === 'LOW_WINS' ? `${label} (fewest wins)` : label;
    })
    .join(', ');
  const formatLabel =
    preview.leagueFormat === 'STANDARD'
      ? null
      : LEAGUE_FORMAT_OPTIONS.find(({ value }) => value === preview.leagueFormat)?.label;

  return (
    <div className="space-y-5 border-b border-border pb-6 text-left">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-muted-foreground">You&apos;re invited to</p>
          <h2 className="heading-section mt-1 text-foreground">{preview.leagueName}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {[
              `${preview.memberCount} of ${preview.maxTeams} teams joined`,
              `${preview.categories.length} categories${preview.presetName ? ` (${preview.presetName})` : ''}`,
              formatLabel && `${formatLabel} format`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <span className={badgeStyles({ tone: closedReason ? 'warning' : 'brand', size: 'sm' })}>
          {closedReason
            ? 'Closed'
            : preview.openSpots > 0
              ? `${preview.openSpots} open`
              : 'Claim a team'}
        </span>
      </div>

      {closedReason && (
        <div role="note" className={cn(alertStyles({ tone: 'outage' }), 'p-3 text-sm')}>
          {closedReason}
        </div>
      )}

      <dl className="grid gap-3 sm:grid-cols-2">
        {[
          {
            term: 'Draft',
            detail: preview.draftDate
              ? formatLeagueTime(preview.draftDate, preview.timeZone)
              : 'Unscheduled',
          },
          {
            term: 'How you win',
            detail:
              preview.scoringMode === 'H2H_MOST_CATEGORIES'
                ? 'You play one opponent a round. Win more stat categories than they do and you win the round.'
                : 'You play one opponent a round. Every category you win, lose or draw counts on the ladder.',
          },
          { term: 'What counts', detail: categoryList },
          {
            term: 'When scores update',
            detail: 'After each AFL game finishes. There are no live scores during a game.',
          },
        ].map(({ term, detail }) => (
          <div key={term} className="border border-border bg-background p-3">
            <dt className="text-sm font-semibold text-foreground">{term}</dt>
            <dd className="mt-1 text-xs leading-5 text-muted-foreground">{detail}</dd>
          </div>
        ))}
      </dl>

      {preview.slots.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-foreground">Which team is yours?</h3>
            <p className="text-xs text-muted-foreground">
              It&apos;s yours once you join the league
            </p>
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
                      <p className="truncate font-semibold">{formatSlotTeamLabel(slot)}</p>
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
                    <span className="block truncate font-semibold">
                      {formatSlotTeamLabel(slot)}
                    </span>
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

const PREVIEW_UNAVAILABLE = 'The league for this code did not load. You can still try to join.';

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
  const [previewRequest, setPreviewRequest] = useState(0);
  /** Why the code opened no league, so a dead link says so before anyone signs up for it. */
  const [previewProblem, setPreviewProblem] = useState('');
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

  useEffect(() => {
    setPreviewProblem('');
    if (code.length !== LEAGUE_CONSTRAINTS.code.length) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();

    async function loadPreview() {
      try {
        const response = await fetch(`/api/leagues/invite/${encodeURIComponent(code)}`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          const refusal = (await response.json().catch(() => null)) as { error?: string } | null;
          if (cancelled) return;
          setPreview(null);
          setPreviewProblem(
            response.status < 500 && refusal?.error ? refusal.error : PREVIEW_UNAVAILABLE
          );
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
        if (cancelled) return;
        setPreview(null);
        setPreviewProblem(PREVIEW_UNAVAILABLE);
      }
    }

    void loadPreview();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [code, previewRequest]);

  const selectedSlot =
    preview?.slots.find((slot) => slot.id === selectedSlotId && slot.status === 'UNCLAIMED') ??
    null;
  const returnPath = buildJoinReturnPath(code, teamName, selectedSlotId || undefined);
  const loginHref = `/login?next=${encodeURIComponent(returnPath)}`;
  const registerHref = `/register?next=${encodeURIComponent(returnPath)}`;

  const handleSelectSlot = (slot: MigrationSlotSummary) => {
    if (selectedSlotId === slot.id) {
      setSelectedSlotId('');
      // Joining under an imported team's name claims it, so the name goes with the choice.
      if (teamName === trimInviteTeamName(slot.teamName)) setTeamName('');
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
      // Someone else may have just taken the team or the last spot, so show what is left.
      setPreviewRequest((request) => request + 1);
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
            'mx-auto rounded-cut border border-border bg-card p-6',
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
            {code ? (
              <p className={cn(badgeStyles({ tone: 'neutral', size: 'md', caps: false }), 'mt-3')}>
                <span>Invite code</span>
                <span className="tracking-[0.15em]">{code}</span>
              </p>
            ) : null}
            {previewProblem ? (
              <p
                role="alert"
                className={cn(
                  alertStyles({ tone: 'outage' }),
                  'mt-3 px-4 py-3 text-sm font-medium'
                )}
              >
                {previewProblem}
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
        <section className="mx-auto max-w-lg rounded-cut border border-border bg-card p-6 text-center">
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
                  'mt-2 h-12 text-center text-lg font-semibold tracking-[0.2em] placeholder:tracking-normal',
                  error && 'border-destructive'
                )}
                disabled={loading}
                required
              />
              <p id="code-hint" className="mt-2 text-sm text-muted-foreground">
                Type the 8-character code or paste the invite link your commissioner sent.
              </p>
              {previewProblem && !error && !alreadyIn ? (
                <p
                  role="alert"
                  className={cn(
                    alertStyles({ tone: 'outage' }),
                    'mt-2 px-4 py-3 text-sm font-medium'
                  )}
                >
                  {previewProblem}
                </p>
              ) : null}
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
                  ? 'You can rename the team here. To pick a different one, choose it from the list.'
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
              {loading
                ? 'Joining league'
                : selectedSlot
                  ? `Claim ${selectedSlot.teamName} and join`
                  : 'Join league'}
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
