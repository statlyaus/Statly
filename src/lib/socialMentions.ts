import type { SocialMention } from '@/types/social';

/**
 * League chat stores a mention as `<@memberId>` in the message text, so a team rename shows the new
 * name on old messages. The capture is the member id.
 */
export const MENTION_TOKEN_PATTERN = /<@([A-Za-z0-9_-]{1,128})>/g;

/** What a mention of a member who is gone (or never existed) reads as. */
export const FORMER_MEMBER_MENTION = '@former member';

export function mentionToken(memberId: string): string {
  return `<@${memberId}>`;
}

/** The member ids a message mentions, each once, in the order they first appear. */
export function mentionedMemberIds(content: string): string[] {
  return [...new Set(Array.from(content.matchAll(MENTION_TOKEN_PATTERN), (match) => match[1]))];
}

/** The text as a reader sees it: each mention as `@Team Name`, or `@former member`. */
export function mentionsToText(content: string, mentions: readonly SocialMention[]): string {
  const names = new Map(mentions.map((mention) => [mention.memberId, mention.teamName]));
  return content.replace(MENTION_TOKEN_PATTERN, (_token, memberId: string) => {
    const teamName = names.get(memberId);
    return teamName ? `@${teamName}` : FORMER_MEMBER_MENTION;
  });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Turns each `@Team Name` of a picked member back into their `<@memberId>` token. One pass with the
 * longest names first, so "@Hawks Reserves" is never read as "@Hawks" plus text, and a name followed
 * by more letters ("@Hawksbury") is left alone.
 */
export function textToMentions(text: string, picked: readonly SocialMention[]): string {
  const byName = new Map(
    picked
      .filter((mention) => mention.teamName.trim().length > 0)
      .map((mention) => [mention.teamName, mention.memberId])
  );
  if (byName.size === 0) return text;
  const names = [...byName.keys()].sort((left, right) => right.length - left.length);
  const pattern = new RegExp(`@(${names.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}])`, 'gu');
  return text.replace(pattern, (whole, teamName: string) => {
    const memberId = byName.get(teamName);
    return memberId ? mentionToken(memberId) : whole;
  });
}
