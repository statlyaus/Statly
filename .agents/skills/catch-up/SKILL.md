---
name: catch-up
description: Trigger this if the user says "catch up", "catchup" or "catch me up". Gets them back into an old session's work, or clears it out if the work is no longer needed. For a plain "progress?" or "status?", use statly-status.
---

# Catch up

Get the user back into flow on an old session with as little reading as possible, or clear the work
out if it is no longer needed. Adapted from the `catch-up` skill in `t3dotgg/tstack`; this version is
Statly-owned.

"Catch up" authorizes, for this session's own work only: closing its pull requests and the issues it
opened, commenting on the pull request that replaced it, merging `main` into its branch, and stopping
what it started. It never authorizes merging a pull request, turning on auto-merge, force-pushing, or
closing or pushing to another session's work. Use `leaving-pr-comments` for every GitHub comment.

## 1. Check whether the work is still needed

Fetch `origin`, then check live GitHub and `origin/main`. The conversation, memory and handoff notes
are leads, not proof.

- Was this session's pull request already merged or closed?
- Does the problem still exist on `main`, or was it fixed, removed or made obsolete?
- Is another session or pull request further along with the same work?
- Does it still matter enough to deserve the user's attention?

Choose **DROP** only when the evidence is clear. Choose **CONTINUE** when the work is still needed or
the call is borderline. If the pull request merged and nothing is left, there is nothing to close:
clean up and say it is done.

## 2A. DROP: close, notify, clean up

1. **Save first.** List uncommitted files, unpushed commits and gitignored data
   (`git status --porcelain --ignored`). Leave them in place and name them in the receipt. Never
   delete a branch or worktree that holds them.
2. **Close** this session's open pull requests and the obsolete issues it opened, each with a one-line
   reason. If an open pull request replaces the work, leave the shared issue open for it to close.
3. **Notify.** If another open pull request replaces this one, comment there with a link to the closed
   one, so it can be reopened if the replacement does not land.
4. **Clean up** only what this session started (dev servers, watchers, disposable databases), by its
   recorded task ID, PID or name. Check a PID's command line before stopping it. Never stop anything
   by port, process name or pattern. Leave shared data and anything you cannot identify, and list it.
5. **Report** what was closed and why, with links. If any step failed, say which one and leave the
   rest as it is.

## 2B. CONTINUE: modernize, then explain

1. **Modernize** with the `modernize` skill, including its check for work on `main` that conflicts in
   meaning even though Git merges cleanly.
   - Still fits, with a pull request, and conflicts or needs something from `main`: merge `main` into
     the branch as `pr-findings` says, run the touched boundary's checks, and push. Being BEHIND
     alone needs nothing.
   - Still fits, with no pull request: leave uncommitted edits alone and say what is not pushed yet.
   - No longer fits, or needs a rebuild: stop before pushing and put the smallest credible rewrite
     in the summary.
2. **Explain** in plain English that can be read in 15 seconds. No commit log, no diff walkthrough:

```
**What this is:** <one sentence: the problem and why it still matters>
**Where it's at:** <pull request link, what is built, what changed just now, CI and review state>
**What's left:** <1 to 3 bullets: real blockers or remaining work>
Waiting on: <the blocker and who holds it, or "nothing">
Next: <You: or Me:> <one concrete step or one decision, recommendation first>
```
