# Statly Companion: Chrome Extension (Manifest V3)

Year-round browser companion for **Statly AFL 9-Cat Fantasy**:

1. **1-Click League Migration (Pre-season):** On any Keeper Fantasy, AFL Fantasy Draft, SuperCoach Draft, or Ultimate Footy ladder/teams page, click **Import this page’s league** in the toolbar popup to pre-fill `/leagues/new` with your league name, ladder order, Ghost Teams, and Reigning Premier / Wooden Spoon badges (with a 1-click AI screenshot fallback if a site renders non-table markup).
2. **9-Cat Value & League Availability Badges (All season):** Automatically annotates full `"First Last"` AFL player names on **FootyWire**, **AFL.com.au**, **DFS Australia**, **FanFooty**, **Wheelo Ratings**, **Zero Hanger**, and **Keeper Fantasy** with their Statly 9-Cat rank, standout categories, rich per-game & Z-score hover/focus breakdown, and whether they are on your team, owned, on waivers, or a free agent in your active league. A name two AFL players share gets no badge. Every player named in a paragraph is badged, up to 1,000 badges a page. Without a league, badges show the public rankings and no availability.
3. **Live Weekend H2H Matchup & Quick-Links Popup:** Shows your live round category score (`5–3–1`), top 3 closest swing categories, or that you have a bye or no matchup that round, manual sync refresh, and one-click links to your league tabs without leaving the page you are reading.

## Local Development (`Load unpacked`)

1. Open `chrome://extensions` in Chrome, Brave, Arc, or Edge.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this `extension/` directory (no build step required).
4. Click the **Statly Companion** toolbar icon and click **Connect** to link your browser session at `/companion/connect`.

To build the package for the Chrome Web Store, follow
[the release runbook](../docs/runbooks/extension-release.md).
