/**
 * Who an invite lets in, in one line (Apple HIG, Collaboration and sharing: a short summary of the
 * sharing permissions). It matches the join command: a code works until the league is full, its
 * competition is published or its draft starts (`joinLeague` in src/server/leagues/memberCommands.ts).
 * It works again if the fixture is withdrawn because a coach left before the draft.
 */
export const INVITE_ACCESS_SUMMARY =
  'Anyone with the link or code can join until the league is full, its fixtures are set or the draft starts.';
