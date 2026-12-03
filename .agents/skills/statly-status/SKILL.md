---
name: statly-status
description: Answer the owner's status questions with live facts in the short reply format. Use whenever the owner asks "progress?", "status?", "where are we?", "where are we with X?", "what's next?", "what's left in this session?", "has it merged?" or "what are you waiting on?", and at the start of a turn that only asks for an update. Use it even for a one-word "progress?": he asks that more than anything else, and a vague or stale answer makes him ask again.
---

# Statly status

The owner asks for progress more than anything else, often twice in a row. The answers that failed him were long, built from memory, or ended without a clear next step.
This skill makes the answer short, checked and actionable.

## 1. Work out the scope

- Bare "progress?" or "status?" while this session has work in flight: this session's work only.
- "Where are we with X?": X only. Name what X is in your first line so he knows you understood.
- "What's left in this session?": this session's unfinished steps and its open pull requests.
- At the start of a session, or "where are we overall?": the whole project, kept to the five things
  that matter most.

## 2. Gather live facts

Check, don't remember. Memory files, local instructions and handoffs are leads; the live state wins where they
disagree. A relayed number that turns out wrong costs more than the minute it takes to check.

- This session: the task list, background agents and tasks still running (never predict their
  result; say they are running), and sessions you started (`list_sessions` with `linked: true`, where the desktop app offers it).
- Pull requests: `bash .agents/skills/statly-status/pr-board.sh` prints one line per open pull
  request (merge state, auto-merge, failed and pending checks) and the last five merges. For the
  pull request bound to this session, `get_status` adds review comments and why it is blocked.
- Deploys, only when asked or when a merge should have gone live: the latest run of the Deploy
  production workflow (`gh run list --repo statlyaus/Statly --workflow "Deploy production" --limit 3`).
- The grading VM, snapshot or genuine database: load `statly-grading-vm` first; it says what exists.
- A count you will quote (open pull requests, failing checks, findings): re-run the query that gives
  it. Do not copy a number from earlier in the conversation.

## 3. Sort what you found

Put every item in one of three groups, and drop items that need nothing from anyone:

- Needs the owner: a decision, an approval, a login, a payment, a key only he holds.
- Blocked on something else: CI running, a failed check, a merge conflict, another session, Google.
- Moving on its own: auto-merge on and checks passing, a deploy running.

Merge states from `pr-board.sh`: `CLEAN` can merge (and will, if auto-merge is on); `BLOCKED` waits
on required checks or review; `DIRTY` has a conflict; `BEHIND` is behind `main`; `UNSTABLE` has a
non-required check failing or still running; `UNKNOWN` is not computed yet, so re-run before
reporting it; `DRAFT` and `HAS_HOOKS` are rare and mean what they say.

## 4. Reply in the owner's format

```
<The answer in one sentence: what is done or where it stands.>
- <at most 5 short bullets, one fact each, numbers checked in step 2>
Waiting on: <the blocker and who holds it, or "nothing">
Next: <You: or Me:> <the next concrete step>
```

- Under 150 words. One line per pull request at most: number, what it does in plain words, its
  state. Link pull requests as `[statlyaus/Statly#1637](https://github.com/statlyaus/Statly/pull/1637)`.
- No narration of what you checked. No history unless he asks why.
- `Waiting on:` names a holder: You, Me, CI, a named session, Google. Your own running work reads
  `Me: <what>, about N min, I report when done`.
- `Next:` is never "nothing". Finished work says `Next: done` and what is now true.
- If the next step is his decision, also ask it with AskUserQuestion: one short question, the
  recommended option first.

## 5. Then act on what you own

If the status shows something this session owns and can fix without him (a failed check on its pull
request, a conflict), say so on the `Next: Me:` line and handle it after replying through
`pr-findings`: the owner wants recommendations carried through, not offered. Do not start work outside this session's task to fill the gap.
