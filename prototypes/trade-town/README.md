# Trade town (parked prototype)

Parked on 2026-11-29. This is a throwaway mockup, not production code. Nothing in `src/` uses it.

Open `index.html` in a browser. It plays the Essendon–Melbourne 2024 trade
(`external-transaction:196807f5…16bb`) as an animated isometric town.

## The question it answered

The trade tree showed Levi Ashcroft twice on that trade, because Brisbane spent two picks that came out
of it on his father-son bid, and the tree drew each bid share like a whole player. The owner wanted a
picture in motion that shows where every asset in a trade went, in order.

## What the owner approved

- Each club is a house in its colours, with its own building, garden and ground. Houses sit on terraces
  down a hill: the two clubs in the trade at the top, clubs that joined later further down.
- Every trade happens at a table marked TRADE in a shared square. General managers in club-coloured
  suits carry their packages over, swap, and walk home. Then the next trade starts.
- At each draft, every club holding picks walks into the DRAFT stadium through its front door and
  comes out with the players it drafted, in guernseys.
- A numbered timeline runs across the top, and the scene fits the page width.
- The town follows only the assets and players in the original trade, plus what they were traded on
  for, and stops once each one is a player. Picks a club threw in from elsewhere are not followed.
- Each trade's summary flashes up top right, with no line linking it to the table. It shows every
  club's PAV gain or loss on that trade, from that trade's own published result, in ink (no green or
  red).
- A bid player shows the name and "(bid)", with no PAV.
- Placement would be above the existing tree. Phones would get the same town with the camera
  following the action.
- Club colours and natural greens inside the town would need a scoped exception in
  `docs/product/style-guide.md`, like the story collage.

## Known gaps in the mockup

- Its data is typed in by hand from bundle `trade-story-bundle:f9d841e0…`, not read from the app.
- Two returns are not followed: Gold Coast's 2025 third-rounder from trade 5 (it ends at GWS), and
  picks 44 and 50 that Brisbane got in the three-club trade with West Coast. They show as "+ n more".
- Only six club buildings exist. A real build needs all 18, or buildings generated from club colours.
- The trading table seats four. A plan review counted 14 trades in the bundle with three to five clubs.

## If it is picked up again

Across 323 trades the whole chain runs to a median of 9 events and a maximum of 94, which is why the
scope rule above exists. A review of the build plan suggested:

1. Build the town's events from one index beside `realizedTradeStory.ts`, ordered by trade date, and
   expose the draft year on bid shares and unused picks.
2. Server-render the static scene. Move walkers with transforms, and load the animation only when
   the town scrolls into view.
3. Add a Pause control, show the final state under reduced motion, and give screen readers an ordered
   list of the events.
4. Hide the town on phones until the camera-follow version exists.
