import 'server-only';

import type { Prisma, SocialConversationKind } from '@prisma/client';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { mentionsToText } from '@/lib/socialMentions';
import type {
  SocialContentType,
  SocialReportCase,
  SocialReportCaseList,
  SocialReportContentType,
  SocialReportedCopy,
  SocialReportPlace,
  SocialReportReason,
  SocialReportState,
} from '@/types/social';

import {
  isActivePrismaMembership,
  LEAGUE_MANAGER_MEMBER_SELECT,
  leagueManagerUserIds,
} from '../activeMembership';

import {
  requireLeagueSocialAccess,
  requireSocialManager,
  type LeagueSocialAccess,
} from './socialAccess';
import { removeSocialMessage, removeSocialPost, removeSocialReply } from './socialCommands';
import { loadMentionNames, type MentionNames } from './socialDto';
import { SocialError } from './socialErrors';
import { closeOpenReports, reviewableReportsWhere } from './socialReportState';
import { resolveReportCaseSchema } from './socialValidation';

const nameSelect = {
  teamName: true,
  isActive: true,
  status: true,
} satisfies Prisma.LeagueMemberSelect;

const reportSelect = {
  id: true,
  contentType: true,
  contentId: true,
  reason: true,
  details: true,
  createdAt: true,
  retainedContentJson: true,
  authorMember: { select: nameSelect },
  reporterMember: { select: nameSelect },
  // Only its kind, to say "Direct message". Its id must never leave this file.
  conversation: { select: { kind: true } },
} satisfies Prisma.SocialReportSelect;

type ReportRecord = Prisma.SocialReportGetPayload<{ select: typeof reportSelect }>;
type NamedMember = ReportRecord['authorMember'];

interface LiveContent {
  copy: SocialReportedCopy;
  removed: boolean;
  conversationKind: SocialConversationKind | null;
}

/** A coach who has left, or whose account is deleted, is never named. */
function memberName(member: NamedMember): string {
  return member && isActivePrismaMembership(member) ? member.teamName : 'Former member';
}

/**
 * Whether commissioners see who reported something. This is the only place that decides: return
 * null here and the page leaves the names out. The reported coach never sees them either way.
 */
function reporterNameForManagers(report: ReportRecord): string | null {
  return memberName(report.reporterMember);
}

/**
 * The open reports a commissioner can act on, one case per message, post, reply or coach. Reports about
 * something they wrote themselves are left out; another commissioner has to deal with those.
 */
export async function listOpenReportCases(
  leagueId: string,
  userId: string
): Promise<SocialReportCaseList> {
  const access = await requireLeagueSocialAccess(leagueId, userId);
  requireSocialManager(access);

  const reports = await prisma.socialReport.findMany({
    where: reviewableReportsWhere(access),
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    select: reportSelect,
  });
  await logCasesNobodyCanReview(access);

  const groups = new Map<string, ReportRecord[]>();
  for (const report of reports) {
    const key = contentKey(report);
    const group = groups.get(key);
    if (group) group.push(report);
    else groups.set(key, [report]);
  }
  const [live, selfDeleted] = await Promise.all([
    loadLiveContent(access, reports),
    loadSelfDeletedKeys(access, reports),
  ]);
  const cases = [...groups].map(([key, group]) =>
    toReportCase(group, live.get(key), selfDeleted.has(key))
  );
  const mentionNames = await loadMentionNames(
    prisma,
    leagueId,
    cases.flatMap((item) =>
      item.place === 'league-chat' ? item.copies.map((copy) => copy.text) : []
    )
  );
  return { cases: cases.map((item) => withMentionNames(item, mentionNames)) };
}

/**
 * Removes the reported content, or dismisses the reports and leaves it up. Either way every open
 * report on it closes at once. The reports are claimed first, so of two commissioners acting
 * together one succeeds and the other gets a CONFLICT with nothing changed.
 */
export async function resolveReportCase(
  leagueId: string,
  userId: string,
  input: unknown
): Promise<{ contentType: SocialReportContentType; contentId: string; closed: number }> {
  const parsed = resolveReportCaseSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Report decision is invalid', parsed.error.flatten());
  }
  const access = await requireLeagueSocialAccess(leagueId, userId);
  requireSocialManager(access);
  const { contentType, contentId, action } = parsed.data;
  const note = parsed.data.note || undefined;

  return prisma.$transaction(async (tx) => {
    const reported = await tx.socialReport.findMany({
      where: { leagueId, seasonId: access.seasonId, contentType, contentId },
      select: { authorUserId: true, reason: true, status: true },
    });
    // The same answer whether nothing was reported or it was the commissioner's own words, so they
    // do not learn from here that someone reported them.
    if (reported.length === 0 || reported.some((report) => report.authorUserId === userId)) {
      throw new SocialError('NOT_FOUND', 'Report not found');
    }

    const closed = await closeOpenReports(
      tx,
      access,
      { contentType, contentId },
      { status: action === 'remove' ? 'REMOVED' : 'DISMISSED', note }
    );
    if (closed === 0) {
      throw new SocialError('CONFLICT', 'Another commissioner has already handled this report.');
    }
    if (action === 'remove') {
      const reasons = [
        ...new Set(reported.flatMap((row) => (row.status === 'OPEN' ? [row.reason] : []))),
      ];
      const options = { reason: note ?? `Reported: ${reasons.join(', ')}`, fromReport: true };
      if (contentType === 'member') {
        throw new SocialError(
          'VALIDATION',
          'A coach cannot be removed from here. Remove them in league settings, then close the report.'
        );
      }
      if (contentType === 'message') await removeSocialMessage(tx, access, contentId, options);
      else if (contentType === 'post') await removeSocialPost(tx, access, contentId, options);
      else await removeSocialReply(tx, access, contentId, options);
    }
    return { contentType, contentId, closed };
  });
}

function contentKey(content: { contentType: string; contentId: string }): string {
  return `${content.contentType}:${content.contentId}`;
}

function toReportCase(
  reports: ReportRecord[],
  live: LiveContent | undefined,
  deletedByAuthor: boolean
): SocialReportCase {
  const [first] = reports;
  const contentType = first.contentType as SocialReportContentType;
  const kept = reports.flatMap((report) => readRetainedCopy(report.retainedContentJson) ?? []);
  const newestKept = kept.at(-1);
  const removed = !live || live.removed;

  let state: SocialReportState = 'unchanged';
  if (removed) state = deletedByAuthor ? 'deleted-by-author' : 'removed';
  else if (newestKept && !sameCopy(newestKept, live.copy)) state = 'edited';

  // Reports from before copies were kept fall back to the one live item, unless it is gone.
  const fallback = !removed ? [live.copy] : [];
  return {
    contentType,
    contentId: first.contentId,
    place: placeOf(contentType, first.conversation?.kind ?? live?.conversationKind ?? 'LEAGUE'),
    authorName: memberName(first.authorMember),
    state,
    copies: kept.length > 0 ? distinctCopies(kept) : fallback,
    reports: reports.map((report) => ({
      id: report.id,
      reason: report.reason as SocialReportReason,
      details: report.details,
      reporterName: reporterNameForManagers(report),
      reportedAt: report.createdAt.toISOString(),
    })),
  };
}

function placeOf(
  contentType: SocialReportContentType,
  conversationKind: SocialConversationKind
): SocialReportPlace {
  if (contentType === 'member') return 'coach';
  if (contentType !== 'message') return contentType;
  if (conversationKind === 'DM') return 'direct-message';
  return conversationKind === 'GROUP' ? 'group' : 'league-chat';
}

/** Reads only the known fields, so nothing else that is ever retained can reach the page. */
function readRetainedCopy(value: Prisma.JsonValue): SocialReportedCopy | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const text = value.content ?? value.body;
  if (typeof text !== 'string') return null;
  return toCopy({
    text,
    title: typeof value.title === 'string' ? value.title : null,
    giphyId: typeof value.giphyId === 'string' ? value.giphyId : null,
  });
}

function toCopy(input: {
  text: string;
  title?: string | null;
  giphyId?: string | null;
}): SocialReportedCopy {
  return {
    ...(input.title ? { title: input.title } : {}),
    text: input.text,
    ...(input.giphyId ? { gif: { provider: 'giphy' as const, id: input.giphyId } } : {}),
  };
}

function sameCopy(left: SocialReportedCopy, right: SocialReportedCopy): boolean {
  return left.text === right.text && left.title === right.title && left.gif?.id === right.gif?.id;
}

/** Reports made before and after an edit hold different text, and a commissioner needs both. */
function distinctCopies(copies: SocialReportedCopy[]): SocialReportedCopy[] {
  return copies.filter(
    (copy, index) => copies.findIndex((candidate) => sameCopy(candidate, copy)) === index
  );
}

function withMentionNames(item: SocialReportCase, names: MentionNames): SocialReportCase {
  if (item.place !== 'league-chat') return item;
  const mentions = [...names].map(([memberId, teamName]) => ({ memberId, teamName }));
  return {
    ...item,
    copies: item.copies.map((copy) => ({ ...copy, text: mentionsToText(copy.text, mentions) })),
  };
}

/** The reported items as they are now, each by its own id: never the thread around one. */
async function loadLiveContent(
  access: LeagueSocialAccess,
  reports: ReportRecord[]
): Promise<Map<string, LiveContent>> {
  const idsOf = (contentType: SocialReportContentType) => ({
    in: reports.flatMap((report) => (report.contentType === contentType ? [report.contentId] : [])),
  });
  const where = (contentType: SocialContentType) => ({
    leagueId: access.leagueId,
    seasonId: access.seasonId,
    id: idsOf(contentType),
  });
  const status = { id: true, deletedAt: true, moderationStatus: true } as const;
  const [messages, posts, replies, coaches] = await Promise.all([
    prisma.socialMessage.findMany({
      where: where('message'),
      select: {
        ...status,
        content: true,
        giphyId: true,
        conversation: { select: { kind: true } },
      },
    }),
    prisma.socialPost.findMany({
      where: where('post'),
      select: { ...status, title: true, body: true },
    }),
    prisma.socialReply.findMany({ where: where('reply'), select: { ...status, body: true } }),
    prisma.leagueMember.findMany({
      where: { leagueId: access.leagueId, id: idsOf('member') },
      select: { id: true, teamName: true },
    }),
  ]);
  const isRemoved = (row: { deletedAt: Date | null; moderationStatus: string }) =>
    row.deletedAt !== null || row.moderationStatus === 'REMOVED';
  return new Map<string, LiveContent>([
    ...messages.map((row): [string, LiveContent] => [
      contentKey({ contentType: 'message', contentId: row.id }),
      {
        copy: toCopy({ text: row.content, giphyId: row.giphyId }),
        removed: isRemoved(row),
        conversationKind: row.conversation?.kind ?? null,
      },
    ]),
    ...posts.map((row): [string, LiveContent] => [
      contentKey({ contentType: 'post', contentId: row.id }),
      {
        copy: toCopy({ text: row.body, title: row.title }),
        removed: isRemoved(row),
        conversationKind: null,
      },
    ]),
    ...replies.map((row): [string, LiveContent] => [
      contentKey({ contentType: 'reply', contentId: row.id }),
      { copy: toCopy({ text: row.body }), removed: isRemoved(row), conversationKind: null },
    ]),
    // A reported coach's copy is their team name: "edited" means they have renamed the team since.
    ...coaches.map((row): [string, LiveContent] => [
      contentKey({ contentType: 'member', contentId: row.id }),
      { copy: toCopy({ text: row.teamName }), removed: false, conversationKind: null },
    ]),
  ]);
}

/** Items whose latest removal was by their own author. */
async function loadSelfDeletedKeys(
  access: LeagueSocialAccess,
  reports: ReportRecord[]
): Promise<Set<string>> {
  const records = await prisma.socialModerationRecord.findMany({
    where: {
      leagueId: access.leagueId,
      seasonId: access.seasonId,
      contentId: { in: reports.map((report) => report.contentId) },
      action: { in: ['SELF_DELETE', 'REMOVE'] },
    },
    orderBy: { createdAt: 'asc' },
    select: { contentType: true, contentId: true, action: true },
  });
  // Later records overwrite earlier ones, so a removal after a restore is the one that counts.
  const latest = new Map(records.map((record) => [contentKey(record), record.action]));
  return new Set([...latest].flatMap(([key, action]) => (action === 'SELF_DELETE' ? [key] : [])));
}

/**
 * A league whose only commissioner is the reported coach has nobody to review the report, so it
 * stays open. The log says so by id alone; the commissioner is told nothing.
 */
async function logCasesNobodyCanReview(access: LeagueSocialAccess): Promise<void> {
  const aboutViewer = await prisma.socialReport.findMany({
    where: {
      leagueId: access.leagueId,
      seasonId: access.seasonId,
      status: 'OPEN',
      authorUserId: access.userId,
    },
    select: { id: true },
  });
  if (aboutViewer.length === 0) return;
  const league = await prisma.league.findUnique({
    where: { id: access.leagueId },
    select: { ownerId: true, members: { select: LEAGUE_MANAGER_MEMBER_SELECT } },
  });
  if (!league || leagueManagerUserIds(league).some((id) => id !== access.userId)) return;
  logger.warn('Chat reports are about the only commissioner, so nobody can review them', {
    leagueId: access.leagueId,
    seasonId: access.seasonId,
    reportIds: aboutViewer.map((report) => report.id),
  });
}
