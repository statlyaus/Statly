# Statly skill routing

This policy is the Statly-owned routing layer over the locked upstream skills. The upstream files
remain byte-for-byte compatible with `skills-lock.json`; where their instructions conflict with this
document or root `AGENTS.md`, the Statly guidance wins.

## Availability rule

Any skill not installed under `.agents/skills/` is unavailable and must not be recommended or
invoked. Mentions of unavailable upstream skills inside locked upstream files (for example
`/setup-matt-pocock-skills` in `to-spec` and `to-tickets`, or `code-review` in `tdd`) are
descriptive upstream content, not routes that Statly supports. Do not approximate a missing route
by creating its expected files or by silently substituting a different workflow.

Use these supported routes:

- New or materially unresolved product work: `grilling`, reconciled with the canonical docs in
  `docs/agents/domain.md`; use `prototype` only for a question requiring a runnable answer.
- Large implementation: `to-spec`, then `to-tickets`, then `ponytail` with `tdd`.
- Focused implementation: `ponytail` with `tdd`.
- Difficult defects: `diagnosing-bugs`, then `tdd` for the correction.
- Architecture and module design: `codebase-design`, with `docs/agents/domain.md` where terminology
  or ownership is involved.
- Review: `review-loop`; use `product-design-review` for product-level UI review.
- Before the owner sees any visual or user-facing wording (mockup, page, screenshot, preview,
  explainer, empty or error state): `statly-brand-gate`, which runs `npm run brand:audit`, the
  manual brand checks and the copy pass, and reports one receipt line.
- Status questions ("progress?", "where are we?", "what's next?"): `statly-status`, which checks
  live state and answers in the owner's short reply format.
- Writing or reviewing React and Next.js code (components, hooks, effects, data fetching, bundle
  size): `vercel-react-best-practices`. Writing or reviewing TypeScript types (casts, `any`,
  narrowing, exhaustiveness): `ts-best-practices`, with `zod` as the boundary validator.
- Merge or rebase conflicts: `resolving-merge-conflicts`.
- Documentation drift: `docs-sweep-loop`.
- Draft-room reliability: `draft-reliability-loop`.
- Delivery, from a working change to a merged pull request: the Statly-owned adaptations of
  `t3dotgg/tstack` in `docs/agents/delivery-skills.md`. `review-loop` ("review loop") before a pull
  request; `council` for security, auth, data loss, state or architecture; `file-pr` to open one;
  `pr-findings` on every CI monitor event; `modernize` for an old pull request; `takeover` for
  another session's work; `catch-up` to resume or drop an old session's own work;
  `leaving-pr-comments` for every GitHub comment; `full-send` and `full-stop` when the user walks
  away. Offer the fitting one at its moment; run `full-send`, `full-stop`, `council`, `catch-up` and
  a `modernize` update or rebuild only on the user's word.

Statly override: `grilling` asks one question at a time through the AskUserQuestion tool (owner
preference), not as prose questions inside a reply.

`vercel-react-best-practices` and `ts-best-practices` are review checklists, not refactor mandates:
apply them to code a change already touches, never as a reason to widen its scope. Where their
upstream wording says "this project", read it as general guidance under Statly's own rules.

Where `ponytail` conflicts with `statly-engineering-workflow` (planning gates, `tdd`
red-green-refactor, test-framework use) or root `AGENTS.md`, the Statly guidance wins. Its
exceptions for validation, security, and accessibility always apply.

The mandatory `statly-engineering-workflow` remains the routing authority for repository changes and
may narrow these routes further.

## Claude Code registration

Claude Code loads skills only from `.claude/skills/`, which holds one symlink per registered skill
into `.agents/skills/`. Registered: `statly-engineering-workflow`, `grilling`, `to-spec`,
`to-tickets`, `ponytail`, `tdd`, `diagnosing-bugs`, `resolving-merge-conflicts`, `codebase-design`,
`prototype`, `docs-sweep-loop`, `draft-reliability-loop`, `product-design-review`, `unslop-design`,
`statly-brand-gate`, `statly-status`, `review-loop`, `council`, `file-pr`, `pr-findings`,
`modernize`, `takeover`, `catch-up`, `leaving-pr-comments`, `full-send`, `full-stop`,
`vercel-react-best-practices`, and `ts-best-practices`.

Every installed skill is registered. To register a new one, add its symlink:
`ln -s ../../.agents/skills/<name> .claude/skills/<name>`.

## Reply length

`.claude/hooks/concise-reply.mjs` keeps Claude Code's chat replies short, in cloud and local sessions
alike. It reminds the agent of the limits on every message and sends an overlong final reply back once
to be shortened. Limits: 80 words in total and 35 in any paragraph; code blocks do not count. Asking for
"more detail" or "the full report" lifts them for that turn. Change the limits at the top of the script.

## Repository-owned persistence

Do not follow upstream instructions to create `CONTEXT.md`, `CONTEXT-MAP.md`, or `docs/adr/`. Record
domain language in `docs/domain/`, architecture decisions in `docs/architecture/`, specifications and
tickets in GitHub Issues when authorized, and delivery history in the pull request.

## Agents

Claude Code loads project subagents from `.claude/agents/`.

`repo-steward` audits the whole repository for dead weight, over-engineering, AI-slop prose,
stock-SaaS design and disorder. Each run checks the whole repository for unused code (`knip.json`
scopes `npx knip@6.44.1`), docs and worktrees, and reviews one area in rotation plus the past week's
changes with `ponytail`, `codebase-design`, `unslop-design`, `product-design-review` and
`docs-sweep-loop`. It ranks findings SAFE, REVIEW or OWNER and writes its report to
`.statly-local/repo-steward/`. It never edits: the calling session fixes SAFE items through the normal
workflow. The owner's local scheduled task `statly-repo-steward-weekly` runs it every Monday.

It may load the owner's `unslop:unslop` plugin skill when the session lists it. That is an
owner-approved exception to the availability rule above, as is the owner's `humanizer` skill, which
`statly-brand-gate` runs for its copy pass; the copy rules in
`docs/product/style-guide.md` are the tracked baseline.
