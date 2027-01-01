import type { SocialAuthor as SocialAuthorIdentity } from '@/types/social';
import { teamSymbolImageStyle } from '@/lib/teamSymbol';

interface SocialAuthorProps {
  author: SocialAuthorIdentity | null;
  timestamp: string;
  editedAt?: string;
  compact?: boolean;
  timestampStyle?: 'date-and-time' | 'time';
}

function getInitials(value: string): string {
  const initials = value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
  return initials || 'S';
}

function formatTimestamp(value: string, style: 'date-and-time' | 'time'): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Unknown time';
  if (style === 'time') {
    return new Intl.DateTimeFormat('en-AU', {
      timeStyle: 'short',
    }).format(parsed);
  }
  return new Intl.DateTimeFormat('en-AU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
}

/**
 * Coach colours for the avatar and the square beside a name, so each coach's messages are told apart at a
 * glance; a member keeps one colour everywhere they appear. Ten distinct hues, each at least 5.2:1 on
 * white and the canvas, and dark enough for white initials.
 * None is red, which means live, an error or something destroyed.
 */
export const MEMBER_COLOURS = [
  '#1f4fa8',
  '#6b2d5c',
  '#0b6b53',
  '#7a3fb0',
  '#9a5200',
  '#a3266f',
  '#0e6577',
  '#5a6a00',
  '#8a4b14',
  '#475569',
] as const;

function authorKey(author: SocialAuthorIdentity | null): string {
  return author?.userId || author?.displayName || '';
}

function preferredColourIndex(key: string): number {
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) >>> 0;
  }
  return hash % MEMBER_COLOURS.length;
}

/**
 * Gives every author in a conversation a different colour while there are colours left: each takes
 * its preferred colour, or the next free one when another author already has it. Authors are placed
 * in a fixed order (by key), so the same people always get the same colours.
 */
export function assignMemberColours(
  authors: Array<SocialAuthorIdentity | null>
): Map<string, number> {
  const keys = [...new Set(authors.map(authorKey))].sort();
  const taken = new Set<number>();
  const assigned = new Map<string, number>();
  for (const key of keys) {
    let index = preferredColourIndex(key);
    for (let step = 0; step < MEMBER_COLOURS.length && taken.has(index); step += 1) {
      index = (index + 1) % MEMBER_COLOURS.length;
    }
    taken.add(index);
    assigned.set(key, index);
  }
  return assigned;
}

export function memberColourIndex(
  author: SocialAuthorIdentity | null,
  assigned?: Map<string, number>
): number {
  const key = authorKey(author);
  return assigned?.get(key) ?? preferredColourIndex(key);
}

/** A coach's team page, or null for one who has left the league. */
export function coachTeamHref(leagueId: string, coach: SocialAuthorIdentity | null): string | null {
  // The server names a coach who has left "Former member" and keeps their member id.
  if (!coach?.memberId || coach.displayName === 'Former member') return null;
  return `/leagues/${encodeURIComponent(leagueId)}/teams/${encodeURIComponent(coach.memberId)}`;
}

/**
 * The team beside a coach's messages: its symbol, or its initials on the coach's colour, so a quick
 * glance tells coaches apart. Decorative: the name sits beside it.
 */
export function ChatAvatar({
  author,
  colourIndex,
  large = false,
}: {
  author: SocialAuthorIdentity | null;
  colourIndex?: number;
  large?: boolean;
}): React.JSX.Element {
  return (
    <span
      className={`${large ? 'size-11 text-sm' : 'size-8 text-[0.6875rem]'} flex shrink-0 items-center justify-center overflow-hidden rounded-[0.625rem] font-display font-bold leading-none tracking-tight text-background`}
      style={
        author?.avatarUrl
          ? undefined
          : {
              backgroundColor:
                MEMBER_COLOURS[(colourIndex ?? memberColourIndex(author)) % MEMBER_COLOURS.length],
            }
      }
      aria-hidden="true"
    >
      {author?.avatarUrl ? (
        <img
          src={author.avatarUrl}
          style={teamSymbolImageStyle(author.avatarFraming)}
          alt=""
          className="h-full w-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        getInitials(author?.teamName || author?.displayName || 'Former member')
      )}
    </span>
  );
}

/** The member's avatar, or their initials when they have none. Decorative: the name sits beside it. */
function SocialAvatar({
  author,
  compact = false,
}: {
  author: SocialAuthorIdentity | null;
  compact?: boolean;
}): React.JSX.Element {
  return (
    <span
      className={`${compact ? 'size-8' : 'size-10'} flex shrink-0 items-center justify-center overflow-hidden text-xs font-bold tracking-wide text-background`}
      style={
        author?.avatarUrl
          ? undefined
          : {
              backgroundColor: MEMBER_COLOURS[memberColourIndex(author)],
            }
      }
      aria-hidden="true"
    >
      {author?.avatarUrl ? (
        <img
          src={author.avatarUrl}
          style={teamSymbolImageStyle(author.avatarFraming)}
          alt=""
          className="h-full w-full object-cover"
          referrerPolicy="no-referrer"
        />
      ) : (
        getInitials(author?.displayName || 'Former member')
      )}
    </span>
  );
}

export function formatSocialTime(value: string): string {
  return formatTimestamp(value, 'time');
}

export default function SocialAuthor({
  author,
  timestamp,
  editedAt,
  compact = false,
  timestampStyle = 'date-and-time',
}: SocialAuthorProps): React.JSX.Element {
  const displayName = author?.displayName || 'Former member';
  const teamName = author?.teamName || 'Team unavailable';
  const formattedTimestamp = formatTimestamp(timestamp, timestampStyle);

  return (
    <div className="flex min-w-0 items-center gap-3">
      <SocialAvatar author={author} compact={compact} />
      <span className="min-w-0">
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="truncate text-sm font-semibold text-foreground">{displayName}</span>
          <span className="truncate text-xs text-muted-foreground">{teamName}</span>
        </span>
        <span className="block text-xs text-muted-foreground">
          <time dateTime={timestamp}>{formattedTimestamp}</time>
          {editedAt ? <span aria-label="Edited"> · Edited</span> : null}
        </span>
      </span>
    </div>
  );
}
