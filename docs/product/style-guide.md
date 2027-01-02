# Style guide

The rules for every Statly screen: AFL Trades, Fantasy and Tipping. [Design
principles](design-principles.md) says what good looks like, and [Style
decisions](style-decisions.md) records when the owner decided what, and what each decision replaced.
If either disagrees with this page, this page wins.

New work follows every rule. Older code that does not yet is counted in the baselines under
[Enforcement](#enforcement), and [Not built yet](#not-built-yet) lists what has no code.
`/dev/styleguide` shows every token, ground and control on a local server.

## Rules for agents

- MUST use semantic token utilities (`bg-background`, `text-muted-foreground`, `border-input`). NEVER
  palette classes (`text-gray-500`), hex in `className` or `style`, a `--brand-*` primitive in a
  component, or a new area palette.
- MUST use `buttonStyles`, `badgeStyles`, `fieldStyles` and the other recipes in
  `src/components/ui/controlStyles.ts`. NEVER a bare styled `<button>`, `ui/Button.tsx` or
  `ui/Badge.tsx` in new code.
- MUST use Geist for display, UI and reading (`font-display`, `font-sans`) and Caveat for hand
  notes (`font-hand`). NEVER load another font outside the story collage.
- MUST set text in rem, never px, and never below 11px. SVG chart labels and the share card image are
  exempt.
- MUST write sentence case, Australian English and the patterns under [Content](#content).
- MUST format dates, times and numbers with an explicit `en-AU` locale, and league times through
  `formatLeagueTime`. NEVER a bare `toLocaleString()`.
- MUST give every status a word or letter as well as a colour (W, L, D, Live, Provisional).
- MUST keep keyboard access, a visible focus ring, accessible names, 44px touch targets on phones and
  reflow at 390px.
- NEVER add a dark theme or `dark:` utilities.

## Brand

The logo is the lowercase "statly" wordmark with the hand-drawn Sherrin tilted −14°, resting on the
tip of the y. `StatlyWordmark` is its only source. The favicon and home-screen icon are the Sherrin
alone, white on a cobalt square. Basketball and soccer pages swap in a ball drawn the same way.

### Colour

| Name   | Hex       | Use it for                                                                 | Text on it                      |
| ------ | --------- | -------------------------------------------------------------------------- | ------------------------------- |
| Cobalt | `#1a2cff` | The brand, primary actions, links, the current place, one side of a trade  | White                           |
| Ink    | `#111111` | Text, the unified top bar, the other side of a trade, dark feature grounds | White, or sun for the accent    |
| Stone  | `#e8e6e1` | Page sheets, quiet panels, table heads, outage alerts, draws               | Ink or cobalt                   |
| White  | `#ffffff` | Reading ground, app headers, cards, fields                                 | Ink                             |
| Tint   | `#d9ddff` | Provisional, info alerts, table leaders                                    | Ink or deep cobalt `#1220c9`    |
| Sun    | `#ffc247` | Yours and now: your pick, deadlines, selection, highlights                 | Ink only, never white or cobalt |
| Red    | `#c81e1e` | Live, errors and destructive actions only                                  | White                           |

Secondary text is `#55534e`, field edges are `#76726a`, and the hairline is `#c9c5bc`.

Some words need their own text colour to stay readable:

- Warning words use `text-warning-text` (`#7a4a06`). Sun is a fill, `bg-warning` with
  `text-warning-foreground`. NEVER `text-warning`.
- Red words use `text-destructive-text` (`#a81919`). Live and league danger use that same red as words
  and as a fill, while the destructive button fill stays `#c81e1e`.
- Success words use `text-success` (`#0e5a2b`).
- A fill behind a status word is `bg-success-soft`, `bg-warning-soft` or `bg-destructive-soft`.

Red and sun each have one job across every product:

- Red means live, errors, or destructive actions, and always carries its word or letter. Position
  labels, product headers, focus rings and the normal pick clock never use red.
- Sun means yours or now (your pick, your row, deadlines, active selection). One sun area per screen.

### Colour roles

These hold on every ground.

| Role               | Rule                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body text          | At least 4.5:1                                                                                                                                          |
| Labels, 11 to 12px | At least 5.5:1                                                                                                                                          |
| Field edge         | `border-input`, at least 3:1, and used for nothing else                                                                                                 |
| Decorative edge    | `border-border`, no minimum, never the only edge of a control                                                                                           |
| Links              | `text-primary`: cobalt on light grounds, white on cobalt, sun on ink. `textLinkStyles` keeps a name or row link in the text colour, underlined on hover |
| Results            | Win solid, loss outlined, draw stone, always with W, L or D                                                                                             |
| Live               | `--status-live`, always with the word "Live", never a result token                                                                                      |
| Provisional        | Tint, always with the word "Provisional"                                                                                                                |
| Two sides          | Cobalt and ink on edges, lines and bars, never green and red                                                                                            |
| Selection          | Sun with ink text, or ink with white text on a sun ground                                                                                               |
| Error and success  | `destructive` and `success`, never a result token                                                                                                       |

### Grounds

Every tile, card or band sits on a ground: `.ground-white`, `.ground-stone`, `.ground-tint`,
`.ground-cobalt`, `.ground-ink` or `.ground-sun`. The ground sets the colour of the
text, rules, marks, main action, focus ring and results on it, so a component is right on any ground
without knowing which. Aliases such as `--brand-bar` and the field colours do not follow the ground.

- A card inside a coloured ground carries `.ground-white`.
- The main action is cobalt on light grounds, sun on cobalt and ink, and ink on sun.
- Cobalt never touches cobalt, and sun never sits next to tint.
- One sun area per screen, because with two neither reads as "yours".

The public trade pages and the front page set `data-surface="paper"`: a warm page (`#fbfaf7`) with
quiet panels (`#f1efe8`). It changes `--background` and `--muted` only. Every net figure there is ink.

### Product chrome

All three products share one unified shell so AFL Trades, Fantasy and Tipping read as one platform:

| Surface              | Ground           | Purpose                                                              |
| -------------------- | ---------------- | -------------------------------------------------------------------- |
| Top product switcher | `.ground-ink`    | Home, AFL Trades, Fantasy and Tipping links across every product     |
| Product app header   | `.ground-white`  | Wordmark, section tabs with a cobalt active underline, search, menus |
| Product mastheads    | `.ground-cobalt` | Giant wordmark and a line drawing on landing and sign-in pages       |
| Product footers      | `.ground-ink`    | Quiet dark footer anchored to the top utility bar                    |
| Draft room bar       | `.ground-ink`    | Sticky full-screen way-out bar when the standard app shell is hidden |

- Primary actions, active tabs, links and focus rings on light grounds are cobalt across AFL Trades,
  Fantasy and Tipping.
- `data-product` marks the product shell (`fantasy` or `tipping`) for structure and analytics, without
  overriding focus rings or turning primary actions red or yellow.
- Danger actions stay `--destructive` (`#c81e1e`) with white words across every product, so they
  never collide with a cobalt main button.
- Statly home shows all three product cards cleanly on `.ground-cobalt` (AFL Trades), `.ground-ink`
  (Fantasy) and `.ground-stone` (Tipping), with cobalt primary actions and outline buttons below.
- Sign-in, sign-up and password pages use `.ground-cobalt` with the MCG drawing below the words.

### Drawings and pictures

Marks are quick marker lines, 3px wide: loop, underline, arrow, tally, asterisk, goalposts, tick,
strike and burst. They are cobalt on light grounds, white or sun on cobalt, sun on ink and cobalt on
sun.

- A mark points at, circles or counts something real. It never fills empty space and is never red.
- Brand surfaces may use three marks, app screens one.
- A mark never crosses what it decorates. A loop clears its subject by 6px across and 4px up and down.
  Rays start outside the ball.

The masthead carries one line drawing behind the wordmark, always on cobalt. Statly home and AFL
Trades use `public/brand/masthead-mcg.svg`: the MCG, the city and a suburb roofline in sun at 40%,
with no sun disc and no hand note, and the whole stadium in frame. Sign-in pages use the same
drawing below the words. The Fantasy and Tipping front pages have their own marker drawings in sun
and white, shown at 60%: a board of stat categories over a marked-up ground
(`masthead-fantasy.webp`), and a tip sheet over the goalposts (`masthead-tipping.webp`). Each
drawing hangs off the right edge to stay clear of the words. Below 1280px it sits behind the
wordmark only, and phones show its right end.

Each product card on Statly home has one line drawing in its head, `public/brand/card-*.svg`: two
guernseys changing places, a draft board, and a footy through the posts beside a tip sheet. They use
the head's own mark colours, with no club colours, names or logos.

Pictures are realistic generated scenes or licensed black-and-white cutouts, alongside the hand
marks. A generated picture never shows a real person's likeness, a logo or text. It carries no
caption.

Empty states show the hand-drawn Sherrin at 112px, rolling in and rocking twice before it rests.

### Club colours

Club colour appears only in the 13px square beside the club's abbreviation, never as a stripe, card
edge, page head or large fill. `ClubBadge`, `ClubSquare` and `clubSquareBackground` draw it from
`src/lib/clubGuernseys.ts`: both guernsey colours split on the diagonal, main colour top left, inside
a 1px ink edge. White guernseys lead with their trim. Text never sits on a club colour. Fantasy shows
the square, not a club logo, except in the draft rooms and the league Players page, which draw the club's
jumper (`SketchClub`).

### Exceptions

The owner approved each of these. The marker tells the brand audit what to allow, and every other
rule still applies unless the last column says otherwise.

| Where                              | Marker                | What it may do                                                                                                                                                                                                                         |
| ---------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home hero and `/afl/stories`       | `data-collage`, `.sc` | Its own paper, fonts and art colours, named at the top of `storyCollage.css` and `marketHero.css`. Paper, ink and grey text use the brand tokens. Audit skips it                                                                       |
| Trade page head and scarf          | `data-collage`        | Club colours, until the owner's redesign. Audit skips it                                                                                                                                                                               |
| My Team field                      | `data-illustration`   | Jumpers and round drawings                                                                                                                                                                                                             |
| Home club badges (`ClubLogoRow`)   | `data-illustration`   | Large round club squares under "Pick your club", linking to the club pages. The abbreviation sits beneath in ink, on hover, and always on touch                                                                                        |
| Home Season by season chart        | `data-illustration`   | Bars in the winning club's guernsey with a 2px ink edge. A projected year keeps full colour, with a dashed cobalt edge and the word "projected"                                                                                        |
| Club jumpers (`SketchJumper`)      | `data-illustration`   | Pen and coloured pencil, one drawing per club, and the only way a jumper is drawn: Rankings' top three, AFL scores, tipping, My Team, trades, club trades, the method and the move page. The name sits beside or below it, never on it |
| Home Trades worth a look strip     | `data-illustration`   | Four round lockups with both clubs' jumpers and a cobalt PAV line. Words sit off the club colours                                                                                                                                      |
| Move page drawings                 | `data-illustration`   | Pen and coloured pencil (`MoveSketches`): made-up team jumpers in brand colours on the clubroom's pegs, and the step scenes                                                                                                            |
| Draft rooms, player research       | `data-illustration`   | The club's pen and pencil jumper (`SketchClub`, 20px, or 32px in the practice log) beside its abbreviation, in place of the club square                                                                                                |
| Masthead, sign-in panel, wins deck | `data-illustration`   | Line drawings and round shapes, no club colour on text                                                                                                                                                                                 |
| Google and Facebook marks          | `data-provider-logo`  | Their owners' colours on the mark only, not the button                                                                                                                                                                                 |

Each home hero picture also has ready-sized copies in numbered folders beside it, which
`PremadeImage` loads instead of having the server shrink the original. After adding or changing one,
make its copies again:

```sh
node Scripts/design/premade-image-sizes.mjs
```

The audit cannot see text in a child element of a club-coloured shape, so check that by eye.

## Type

| Role        | Setting                                                                      |
| ----------- | ---------------------------------------------------------------------------- |
| Display     | Geist 900, −0.05em tracking, line height 0.9 when it wraps                   |
| Big numbers | Geist 900 at 28px and up, an en dash in scores ("6–3") with room either side |
| UI          | Geist 600 to 800 for buttons, labels, tabs, names and badges                 |
| Label       | Geist 700, 11px, uppercase, 0.1em tracking                                   |
| Reading     | Geist 400 to 600 for sentences, captions, alerts and table numbers           |
| Hand note   | Caveat 700, one short line at 22px or larger, one per view                   |

A heading takes one of four sizes from `src/index.css` and never sets its own at 16px or above:

| Class             | Use                                                                     | Phones | From 640px | Weight |
| ----------------- | ----------------------------------------------------------------------- | ------ | ---------- | ------ |
| `heading-hub`     | The title of a product's front page                                     | 32px   | Up to 56px | 900    |
| `heading-page`    | A page's title, such as Players or a league's name                      | 30px   | 36px       | 900    |
| `heading-section` | A section or league tab, a message page, a dialog with its own sections | 24px   | 28px       | 800    |
| `heading-card`    | A card, panel, dialog or settings group                                 | 18px   | 18px       | 700    |

- A title is always larger than the titles inside it. A smaller title is a UI label at body size or
  below.
- Three places keep their own sizes: the legal pages' `prose` section titles, the story collage, and
  the trade pages' four sizes in `tradeStory.css`.
- Every heading is Geist, except in the story collage.
- Mastheads, posters, social images and the public hero set display lines in lowercase with a full
  stop. Headings everywhere else are sentence case with no full stop. That includes the move page's
  headline, where the logo stands in for the word Statly (`StatlyWordmark size="inline"`).
- `uppercase` is only for labels and badges, never navigation or group headings.
- Numerals are tabular. Table numbers are right-aligned, never centred.
- No display line leaves one word alone on its last line.

## Space, shape and motion

- **Spacing:** 4, 8, 12, 16, 24, 32, 48, 64 or 96px. Tiles and cards pad 24, or 16 on phones. A label
  sits 16 above its content, and a second group in a tile starts 32 below the first. Space inside a
  group is always smaller than space between groups. Layout constants are named `:root` tokens.
- **Home page edge:** the masthead, hero words, club badges and stories share the header's left edge
  (`.mh-edge`). Only art bleeds past it.
- **Shape:** Editorial utility geometry. Cards, panels and tables stay crisp and quiet (0 to 6px
  corners). Interactive controls (`rounded-cut` on buttons, chips, toggles, pagination and fields)
  use a clean 6px corner; floating overlays (`rounded-cut-float` on menus, dialogs, popovers,
  toasts and tooltips) use 8px. Never pills on text buttons or oversized card radii above 8px. The
  move page's boxes (`data-rounded`) are the exception: 16px, and 12px on the draft tiles.
  Hand-drawn wobble stays in the Sherrin wordmark, MCG art, marker accents, story collages and sketch
  jumpers, not
  form controls.
- **Elevation:** Page cards stay flat. Floating overlays lift cleanly with soft editorial elevation
  (`shadow-hard` under light panels, `shadow-hard-cobalt` under ink panels). Dialogs sit on a 60%
  ink scrim (`bg-overlay`). Tooltips have no caret.
- **Motion:** Buttons stay level on hover and press subtly (`active:scale-[0.98]`), under
  `motion-safe:` and never when disabled. Nothing moves under reduced motion. Never flash, pulse or
  shake a clock.
- **Focus:** a 2px solid outline, 2px out, in the ground's focus colour (cobalt on light grounds),
  through `focusOutline`. Never a box-shadow ring, which Windows high contrast removes. Whole-row
  links, public tabs, picture tiles and anything in a scroll strip draw it inside with `focusInset`.
  Sticky headers set `scroll-padding-top`.
- **Targets:** at least 24px, and 44px for every control on a phone.

Each line weight means one thing:

| Line              | Meaning                                         |
| ----------------- | ----------------------------------------------- |
| Hairline (1px)    | Card edges, separation, quiet controls          |
| 1.5px ink         | Under table headers                             |
| 1px input         | Fields, chips and outline buttons (`--input`)   |
| 2px solid ring    | Keyboard focus                                  |
| 3px underline     | The current tab                                 |
| 4px top edge      | Which side                                      |
| 6px sun left edge | Yours. It is the only side stripe allowed       |
| 2px dashed cobalt | Not there yet: an empty slot, a feature to come |
| Red outline       | An error alert, and nothing else                |

## Components

One primitive per job, in `src/components/ui/`.

### Controls

- **Buttons:** `buttonStyles`. Start with a verb and name the object ("Save lineup"). One primary per
  view, first in its row and left-aligned. 44px tall, with the smaller sizes only in dense rows from
  768px; `sm` is 44px on a phone.
  Destructive is red and always confirmed in a dialog. A disabled button is dashed and sits beside its
  reason, and a link styled as a button is disabled with `aria-disabled`. Icon-only buttons need an
  accessible name.
- **Badges:** `badgeStyles`, crisp straight 4px tags. Always a word or letter, three per row at most.
  Uppercase 11px, except that a name, a query or someone's own words pass `caps: false`.
- **Chips and segmented controls:** `chipStyles`, crisp 6px edge with a 1px `--input` border, turning
  sun when picked. `tone: 'ink'` picks in the text colour instead, for a view whose sun area is
  elsewhere, and `onGround` leaves unpicked chips clear on a cobalt or ink ground.
- **Menus, dialogs, sheets, toasts and tooltips:** `floatingStyles`, white with a hairline edge and
  soft elevation, or ink for toasts and tooltips. In a menu the current row gets the sun
  `highlighter`, and the pointer or keyboard position a quiet fill with an inset solid outline
  (`menuItemStyles`). Dialog buttons put the primary first, and a destructive confirm opens on Cancel.
  A destructive choice never sits in a toast, or in a menu without a dialog. Every toast has a Dismiss
  button: an error stays until it is dismissed or replaced, success and info leave after five seconds.
- **Disclosure:** detail people rarely need starts hidden, and the facts the page is for never do. Use
  `<details>` with `disclosureSummary`. A button that opens something in place sets `aria-expanded` and
  `aria-controls` and shows `DisclosureChevron`. A down-then-up arrow is only for extra options of one
  control, beside it, one per view. The label names what opens, never a bare "More".
- **Drag and drop:** `SortableList` with `MoveButtons`. The grip is the only handle. The lifted row is
  translucent and floats with `rounded-cut-float` and `shadow-hard`. A drop where the row started saves
  nothing, and a drop during a save is refused with focus left on the grip. Each pick-up, move and drop
  is read out with the row's name and place. The up and down buttons do the same job and keep focus on
  the row.

### Fields

`fieldStyles`: white with a 1px `--input` edge (at least 3:1 contrast) on every ground. A stone field
reads as disabled.

- The label sits above in sentence case, is tied to its field, and holds only the name. Hints go in
  `aria-describedby`, and errors go below, tied to the field. A group of fields gets a `<fieldset>` and
  `<legend>`.
- A field brings up the keyboard its data needs: `type="search"` with `enterKeyHint="search"`, and
  `inputMode="numeric"` or `"decimal"`. Codes, names and links turn off autofill and autocorrect.
- Known choices get a menu or chips, not a text box. Long text gets a text area.
- Pasting always works, and an invite link pasted into the code box fills in the code.
- A field checks what is typed as it is typed, says what is wrong beside it, and never quietly changes
  or clears the value. Whole numbers use `WholeNumberField`, which holds Save while one shows an error.
- The submit button stays unavailable until the required fields are filled.
- Fields read at 16px on touch screens, because iOS zooms into anything smaller.

### Labels

- Text people cannot change is text, never a read-only or switched-off field. A fixture you cannot edit
  reads "Fixture: Alpha FC v Beta FC".
- Quieter words use `text-muted-foreground`, never a faded colour or `opacity-80`.
- Codes, links, names, error messages and posted text stay selectable.
- A button's visible words begin its accessible name, so voice control can use what it shows.

### Alerts

`alertStyles`. The ground says which kind: tint for info, sun for a deadline, stone for an outage, white
with a red outline for an error, and white with a hairline for success, which says so in words. Text
stays ink. A queued alert floats with the floating cut and hard shadow.

### Navigation

Every product starts with the same 44px Ink (`#111111`) top utility bar (`StatlyProductBar` on
Fantasy and Tipping, and the public header bar on Statly home and AFL Trades) carrying Home, AFL
Trades, Fantasy and Tipping. The active product carries a 3px sun underline.

Below that top strip sits a clean white product header (`.ground-white`) with the wordmark, section
tabs (3px cobalt underline on the current tab), search and account controls. Tabs scroll sideways on
phones with a fade at the edge. On Statly home, the AFL Trades overview and the Fantasy and Tipping
front pages, the bar's logo stays away until the masthead's large wordmark has scrolled behind the
bar (`useMastheadBrand`), so it never shows twice, and its arrival never moves the page. A header
never cuts a link off: when they do not all fit, all of them move into the menu, which for signed-in
Fantasy is below 1280px. Links to other products NEVER sit only inside a dropdown.

On a phone, a league's sections sit in a white bar along the bottom edge (`LeaguePhoneTabBar`): four
sections and More, each a 24px icon over its name, with a 3px cobalt line on the current one. More opens
a sheet with the rest. The league name shrinks to `heading-card` above the section's own title, chat
moves from the corner into the header, and anything else fixed to the bottom sits above
`--bottom-edge`.

### Cards

One card holds one thing, square and flat, and never another card or tile. Spacing, alignment and
hairlines separate the groups inside. A whole form or page is never one card. A titled card is a
`<section aria-labelledby>` pointing at a short sentence-case title. Alerts and dialogs are not cards.

### Collections

- Grids are for pictures. Text goes in a list with hairline rules, one item to a row. A long list may
  flow into columns if it reads down each one.
- Items keep room for a hover lift and the 7px focus ring.
- A collection keeps its shape while people use it. The draft pick train is one sideways row at every
  width. A player moved into a lineup spot is drawn in, so people see where he went.

### Lockups

- A tile with a picture, title and caption is one link or button. It lights up on hover only when all of
  it opens something.
- Tiles, buttons and fields in one row or stack are the same size, and controls sit at least 8px apart.
- A team shows the picture its coach uploaded. A team without one gets a white symbol on a colour, both
  picked from its name by `teamSymbolOf` and drawn by `TeamMark`, so it looks the same on every page.
  The colours are `--team-1` to `--team-9` in `src/index.css`. Never use a team's initials.
  The leagues page shows only pictures coaches uploaded.
- A person shows their sign-in picture, or their initials in white on ink.

### League pages

- Every league tab opens with a full-width `ground-cobalt` band: the league, your team's symbol and name,
  its ladder position and record, and a white card with this round's score. The section tabs sit under it
  in a full-width white bar.
- Views of one table, such as Ladder, Race, Results and Finals, are tabs on top of that table's card.
- Ladder rows are 48px and one line each, with a 32px symbol. A cobalt line sits under the last finals
  place.
- Race rows are taller, with a large team name, its record under it and a large finals chance, bold from
  50%. Bars are `bg-primary` for wins and `bg-secondary` for likely wins. No symbols and no sun row.
- Results show one round at a time: names and categories won, your matchup first and already open.
  Each matchup opens to its categories, with the winning number on `bg-secondary`. No symbols and no
  sun row in this list.
- Finals are one column per week. A game is a stone tile of two teams with their ladder place, and the
  winner's half is `bg-secondary`. Ink lines join each game to the one its winner plays in. An open
  place says who can fill it, such as "1st or 4th". No symbols and no outlines.
- Show the team, its numbers and nothing else. No sentences about where a team stands.

### Chat

- The panel is white. Bubbles are flat with no edge: `ground-cobalt` for your own, on the right, and pale
  stone for everyone else's, on the left. The first of a run has a square corner on its coach's side.
- Bubbles, reaction chips, the message box, its send button and Jump to latest are round, the one
  exception to 6px and 8px corners. Menus and panels keep `rounded-cut-float`.
- A team's symbol sits at 32px in a gutter on the left, once per run, or its initials on the coach's
  colour in place of ink, never red. The name, team and time share one line above the run. A direct message shows only the time.
- A coach's symbol and name open their team page, except for a coach who has left. On a phone the chat
  closes to show the page a link opens.
- Message text is 17px on a phone and 15px on a wider screen.
- A message that mentions you is tint.
- Options stay out of sight until hover or focus. On a phone, a tap on the message opens them. They are a
  menu: reactions first, then one action per line, with what destroys something last and in red.
- Send is a plain icon while the message box is empty. On a computer an emoji button sits beside it; a
  phone has emoji on its keyboard.
- A cobalt hairline with "New messages" marks where the coach left off.
- A message on its way says "Sending…". One that failed is outlined in red, with the reason and Try
  again, Edit and Discard under it.
- Reactions are small chips on the bubble's lower edge, emoji then count; your own have the cobalt edge
  and tint. They are the coaches' words, so the rule against emoji as icons does not apply.

### Tables

`tableStyles`, with its `compactTable`, `compactTh` and `compactTd` for a table inside a card or figure.

- Rows are 44px, or 32px compact on desktop, split by hairlines and never stripes.
- Numbers are right-aligned under matching headers, with fixed decimals per column. Nothing is centred.
- On a wide screen the spare width goes to the number columns, so a name stays near its button.
- My Team and a coach's team page open on the field, with a Field and List switch. The ground is drawn
  to scale (160m by 136m), and each player stands where a team sheet puts them: pockets, flanks and
  wings out wide, the ruck and midfielders in the centre square. Names go straight on the grass with no
  box. Only the player in view is on a white card, and their numbers and button are beside the ground.
- Cards side by side have headers of one height, and a bar along the foot of a page runs its full width:
  `data-page-bar` lifts the chat button above it.
- The header sticks past one screen, the identity column sticks on sideways scroll, and the overflow
  has a visible cue.
- Rankings is plain numbers in columns, with no box, tint, colour or icon on a stat. A standout number is
  bold and a weak one grey, explained in a key that opens from a button. From 100 up a number drops its decimal. On phones the
  sorted heading is underlined with no arrow, and "Total Z" sits under its number.
- Rankings opens with a cobalt band: the title, and the top three for the position and stat in view. The
  table sits under it in one white panel. Position is a row of tabs and the search
  stays in view. Every other choice of players is behind Filters at every width.
- A missing stat is blank, never a dash. A change in place reads "up 3" or "down 2", not a plus or minus
  sign.
- Short headers use `<abbr title="…">`. The default sort is the most important value. A sortable header
  is a button, only the sorted column has `aria-sort` and an arrow, and a second press reverses it.
- Leaders are tinted, not bold, except on Rankings, which uses no tint. Your row is `ground-sun`.
- Names wrap instead of being cut. An ID that must be cut keeps both ends.
- Text people read in turn is a list or table, not a grid of cards. A row that opens a page ends with
  `RowChevron`.

### Numbers, empty states, loading

- `EmptyState` holds one sentence and one way forward. A feature not built yet says "Coming soon" with a
  dashed cobalt edge. A one-line empty inside a list stays text.
- `Spinner` is the only spinner, a cobalt ring that names what is loading.
- `ConfirmDialog` carries the destructive copy rules.

### Charts

- Two series at most, cobalt and ink, labelled directly. Only two-series bars get a key.
- A two-club value line is cobalt for the club first by name and ink for the other, never by who leads.
  Trades with three or four clubs draw guernsey lines.
- Sun marks the moment that matters. Tint and a dashed line mark what is provisional, with the word.
- A club is its square and abbreviation, never colour alone.
- Public trade pages show values, never letter grades or verdict labels.

### Icons

Navigation icons come from `StatlyIcon`, and other controls use Lucide at the same 24px grid.
Outline only and one colour: 16px inline, 20px in buttons, 24px in navigation, inside a 44px tap
area. Icons sit beside words in navigation and primary buttons and never carry meaning alone. No
filled or duotone icons, emoji, or club and AFL logos.

## Content

### Voice

Say what happened in the reader's words. State numbers, names and dates exactly, and report only what
was saved. Use the game's terms correctly.

- **Fantasy and Tipping:** one player talking to another. Contractions are fine. Dry humour belongs in
  success and social moments, never in errors, FAAB or destructive steps.
- **AFL Trades:** a reference. Neutral, third person, no humour.
- Errors, and everything on AFL Trades, prefer "cannot" and "did not" to contractions.

### Mechanics

Australian English, following the Australian Government Style Manual.

| Topic   | Rule                                                                                                                                | Example                   |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| Casing  | Sentence case for headings, buttons, tabs, titles and legal pages                                                                   | "Team settings"           |
| Dates   | Day month year, no ordinals, no comma after the weekday, and the right weekday                                                      | "Saturday 21 March 2026"  |
| Times   | Lower-case am or pm after a non-breaking space, midday and midnight, AEST or AEDT on every deadline. A list may carry one zone note | "6 am AEDT"               |
| Ranges  | "to" in prose, an unspaced en dash in headers and axes, never a slash                                                               | "2021 to 2025", "2021–25" |
| Numbers | Words for zero and one, numerals from 2, a thousands separator, % in the interface and "per cent" in prose                          | "1,240", "62%"            |
| Stats   | Abbreviations from the one Statly table, in `<abbr>`, spelled out on first use                                                      | "I50" for inside 50s      |

### Copy patterns

- **Errors:** what failed, what is still true, what to do. "League not created. Nothing was saved.
  Check your connection and try again."
- **Outages:** what is down and what it blocks, with no promised fix time. "Waivers are down, so your
  claim was not saved. Try again in a few minutes." On AFL Trades: "Trade records are unavailable. This
  page cannot load until they are back."
- **Success:** the saved fact. "Waiver claim saved. It runs at 6 am AEST on Wednesday 17 June."
- **Empty states:** why it is empty, plus one next action.
- **Loading:** name the thing loading.
- **Destructive dialogs:** ask the question, say what happens and whether it can be undone, and put the
  verb on the button ("Remove member", never "OK").

### Trade pages and published facts

- Every comparison states its basis, realised value over each player's first stint at the new club, and
  links to the methodology page.
- "Provisional" is a visible state with a reason and an as-of date, not scattered hedge words.
- Every table carries a source and reviewed-on line.
- A superlative names the group it covers.
- Corrections are visible and dated: what changed, why and when.

### Banned words

- Hype: unlock, unleash, elevate, empower, seamless, effortless, robust, leverage, harness,
  supercharge, game-changer, cutting-edge, delve, pivotal, crucial, journey, embark, landscape,
  testament, underscore, streamline, comprehensive, actionable, "dive in".
- Filler: "it's worth noting", "at its core", "when it comes to", "here's the thing", "the numbers speak
  for themselves", "the data tells a story", "key" as a filler adjective, "quietly" for drama.
- System messages: oops, please, sorry, successfully, invalid, exclamation marks.
- Verdicts: fleeced, robbery, heist, steal, masterstroke, disaster.

### Patterns that read as machine-written

Swapping words rarely fixes these. Rewrite the sentence.

- **Contrast set-ups:** "not X, but Y" when nobody suggested X. State Y. A correction ("Pick 23, not
  32") stays.
- **Groups of three:** adjectives or clauses added for rhythm. List only what the meaning needs.
- **Colon reveals:** "The result: a top-ten pick." Write a plain sentence.
- **Slogan headings:** "Trade. Compare. Win." Headings are noun labels, such as "Trade history".
- **Things that speak:** numbers that "tell a story", pages that "decide". Say what the figure shows.
- **Commentary on the copy:** "This matters", "As you can see". Delete it, or put the fact there.
- **Kicker endings:** a closing maxim or metaphor. End on the last concrete sentence.
- **Em dashes:** none in the interface. Use a full stop, colon or comma.
- **Vague claims:** "better value", "a big win". Give the number and its basis, or cut it.
- **Bold run-ins:** a bold phrase ending in a full stop ahead of the sentence. Write one plain sentence.

If a sentence would fit on another product's page, replace it with a fact that holds only for Statly, or
delete it.

## Tokens

`src/index.css` is the only source: Tailwind v4, `@theme inline`, no JSON pipeline or JavaScript
config. Raw values sit in `:root` as `--brand-*` primitives, and components use the semantic roles
built on them.

## Enforcement

| Check                                                                    | What it holds                                                                                                           |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `designTokenColours.test.ts`                                             | No file gains raw colours over `Scripts/design/raw-colour-baseline.json`                                                |
| `designContrast.test.ts`                                                 | Every token pair, ground, product colour and club square                                                                |
| `headingSizes.test.ts`, `textViews.test.ts`                              | Heading sizes and faces, rem sizes, 16px fields on touch                                                                |
| `sharedButtons.test.ts`, `oneSpinner.test.ts`, `oneEmptyState.test.ts`   | One primitive per job                                                                                                   |
| `labels.test.ts`, `dataEntryKeyboards.test.ts`                           | Labels, read-only text, field keyboards                                                                                 |
| `boxesArchitecture.test.ts`, `collections.test.ts`, `lockups.test.ts`    | Cards, collections, tiles                                                                                               |
| `listsAndTables.test.ts`, `publicTableStyles.test.ts`                    | Tables                                                                                                                  |
| `disclosureControls.test.ts`, `resultTokenUsage.test.ts`                 | Show and hide, result tokens                                                                                            |
| `mastheadVariants.test.ts`                                               | The red and sun mastheads match the original                                                                            |
| `public-trades-brand.test.ts`, `app-brand.test.ts`, `styleguide.test.ts` | The brand audit and axe (WCAG 2.2 AA) in a browser on the main pages, at 1280 and 390px and, for trades, 1024 and 768px |
| `npm run spell`                                                          | Australian English in copy, typos in docs                                                                               |

Unit tests are in `tests/unit/` and browser tests in `tests/e2e/`.

- `npm run brand:audit -- <url>` runs the brand audit (`tests/e2e/helpers/brandAudit.ts`) on one page.
- `node Scripts/design/count-raw-colours.mjs --top 15` lists the raw colours left. After a clean-up,
  lower the baseline with `--write-baseline`. Never raise it.
- Add a pair to `designContrast.test.ts` when a token gains a job.
- A correct word cspell does not know goes in `cspell-words.txt`. A US spelling in copy gets fixed.

## Not built yet

New work does not wait for these, and nothing else on this page is a plan.

- **Marker icons:** the hand-drawn set that replaces the current glyphs, a 2.2px line with round
  ends and a slight wobble on the 24px grid.
- **Sherrin cartoons:** six moods for empty, loading, error and celebration states only, 96 to 128px,
  one per view. Thinking for empty lists, happy for a league made or claim won, running for loading over
  a second, confused for errors, sleepy with the sun for the off-season, and celebrating with a sun
  burst for a finished draft or premiership.
- **`StatValue` and `Skeleton`:** shared parts for big numbers and loading placeholders.
- **Class linting:** `eslint-plugin-better-tailwindcss`, after a trial.
