-- Drop redundant non-unique index already covered by unique index outcome_private_valuation_dispatch_attempt_sequence
DROP INDEX IF EXISTS "outcome_private_valuation_dispatch_attempt_request_idx";
