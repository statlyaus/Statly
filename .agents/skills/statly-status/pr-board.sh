#!/usr/bin/env bash
# One line per open pull request, then the last five merges. Read-only.
# Usage: bash .agents/skills/statly-status/pr-board.sh
set -euo pipefail
repo=statlyaus/Statly
limit=50
open=$(gh pr list --repo "$repo" --state open --limit "$limit" \
  --json number,title,author,isDraft,mergeStateStatus,autoMergeRequest,statusCheckRollup,updatedAt)
echo "Open ($(jq length <<<"$open")):"
# gh gives a running check run an empty conclusion, not null, so fall back to its status.
jq -r '.[] | [.statusCheckRollup[]? | (if (.conclusion // "") != "" then .conclusion else (.state // .status) end)] as $c
  | "#\(.number) \(.title[0:70]) | \(.mergeStateStatus)\(if .isDraft then " draft" else "" end)"
    + " | auto-merge \(if .autoMergeRequest then "on" else "off" end)"
    + " | checks failed \([$c[] | select(IN("FAILURE", "ERROR", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE"))] | length)"
    + " pending \([$c[] | select(IN("PENDING", "IN_PROGRESS", "QUEUED", "EXPECTED", "WAITING", "REQUESTED", "STALE"))] | length)"
    + " | \(.author.login) | \(.updatedAt[0:10])"' <<<"$open"
if [ "$(jq length <<<"$open")" -ge "$limit" ]; then echo "(first $limit only; raise the limit for a full count)"; fi
echo "Merged recently:"
gh pr list --repo "$repo" --state merged --limit 5 --json number,title,mergedAt \
  --jq '.[] | "#\(.number) \(.mergedAt[0:16]) \(.title[0:70])"'
