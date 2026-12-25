---
name: statly-brand-gate
description: The check every Statly visual and every piece of user-facing wording passes before the owner sees it. Use before showing or shipping a mockup, page, component, screenshot, Magic Patterns frame, preview link, explainer, empty state, error message or heading, and whenever the owner says "AI slop", "doesn't fit the brand", "did you use my references", "too wordy", "not plain language" or "huh". Use it even when the owner only asks to "show me" or "try a variation": an unchecked render costs him a decision and gets rebuilt anyway.
---

# Statly brand gate

The owner should never have to ask whether something fits the brand, or decode what he is looking
at. Across Sep to Dec 2026 the most common rework came from the same few causes: building from a
guess instead of his references, breaking a written style rule, copy that read as machine-written or
too technical, and renders with colliding or cramped elements. This gate catches those before he
does. It never replaces his judgment on taste; it removes the faults that waste it.

`docs/product/style-guide.md` is the source of truth. This skill tells you how to check against it;
it does not restate it. Where the two disagree, the guide wins.

## 1. Before building: work from his references

- If the owner gave references (a Magic Patterns canvas, an HTML export, a storyboard, a Dribbble or
  site link, a screenshot), name the one you are following and build that. Do not invent a direction
  he did not ask for.
- Build from an HTML export over a PNG: it carries the real sizes and artwork. Ask for the export
  when you only have a flat image of one of his own boards.
- For a new marketing or hero visual with no reference, agree a brief first: one AskUserQuestion at a
  time (who visits, what they click first, what the picture is, layout), then a worked example.
- After two rejected iterations of the same thing, stop building. Ask what is wrong, one question at
  a time, and restate his answer before trying again. A third guess is how ten hero rounds happened.
- Read the style guide's "Rules for agents" and "Exceptions" before touching UI, plus the
  section for what you are building (Components, Club colours, Content, Trade pages).

## 2. Build with the real parts

Render real components where they exist (`renderToStaticMarkup` under tsx with a .css stub loader
works for static mockups). Use the semantic tokens, `controlStyles.ts`, `StatlyWordmark`, and
`ClubBadge`, `ClubSquare` or `clubSquareBackground()` for club squares; a hand-rolled lookalike fails the audit and drifts from the site.

## 3. Machine audit

```bash
npm run brand:audit -- <url or html file>
```

It checks everything inside `<main>`, the header, the footer and side panels at 1280 and 390px and exits 1 on findings: pills, over-rounded
tiles (> 8px), shadows on static page cards, red outside live, alerts and destructive actions, text under 11px or under 4.5:1,
side stripes, oversized club colour, off-brand fonts. A static mockup must be wrapped in `<main>`; a page
with none is refused. The story collage (`[data-collage]`) is skipped automatically; use `--exclude`
only for another documented exception, and say which. Fix and re-run until it reports zero.

## 4. What the script cannot see

Check each by eye and count them:

1. Geist for display, UI, sentences and table numbers; Caveat only for one short hand note per view.
2. One sun area per screen. Ink text on sun, never white or cobalt.
3. Club colour only in the 13px square beside the abbreviation, with its 1px ink edge. Text never
   sits on club colour.
4. Page cards flat; controls crisp at 6px (`rounded-cut`) and floating overlays at 8px with soft
   elevation (`rounded-cut-float`, `shadow-hard`). Only one primary button per view.
5. Spacing on the 4px scale; nothing cramped against the logo, wordmark or masthead scene.
6. Two sides are cobalt and ink, never good and bad colours. Results carry W, L or D.
7. Every PAV comparison states its basis, linked to the method page.

Then screenshot at 1280 and 390, zoom in, and look for overlaps, text running under images or the
logo, labels that collide with chart marks, sideways scrolling, and elements whose purpose is not
obvious. If you cannot say in one sentence what an element is for, the owner cannot either.

## 5. Copy pass

For any wording that changed (site copy, mockup text, headings, empty and error states):

1. Run the `humanizer` skill when the session lists it (owner-installed, owner-approved): mark the
   tells, rewrite, check every fact survived, final.
2. Check against the style guide's Content section: Australian English, sentence case, banned words,
   and "Patterns that read as machine-written" (contrast set-ups, groups of three, colon reveals,
   slogan headings, kicker endings, em dashes, bold run-ins).
3. Plain language for footy fans (owner preferences on top of the guide): lead with the point in
   one sentence with no numbers, explain an acronym on first use, one idea per paragraph and at most
   three sentences. Headings stay sentence-case noun labels, as the guide says.
4. Say each point once. If a panel or chart already shows it, the copy does not repeat it. Never
   narrate the layout ("on the right", "below"). Cut facts that are true but unneeded.
5. Every number and claim still matches its source. For PAV maths, re-check against
   `src/server/aflTradeIntelligence/modeling/hpnPavCore.ts`.

## 6. Show it with the receipt

Present the work with one receipt line, then the link or screenshot:

> Brand audit 0 findings at 1280 and 390 · manual checks 7 of 7 · copy through humanizer · follows
> <reference name>

If something fails and you are showing it anyway (an early concept, an owner-approved exception),
the receipt names what failed and why. Do not ask "does this fit the brand?": the receipt answers
that. Ask only about taste, with AskUserQuestion, one question.

End with where to see it: the preview or localhost URL, or the artifact link.
