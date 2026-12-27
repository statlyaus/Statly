-- A commissioner took back the last draft pick while the draft was paused.
ALTER TYPE "LeagueCompetitionAuditEventType" ADD VALUE IF NOT EXISTS 'DRAFT_PICK_UNDONE';
