-- Record a player's prior listed position whenever a catalogue or position sync changes eligibility.
ALTER TABLE "Player" ADD COLUMN "previousPosition" TEXT;
