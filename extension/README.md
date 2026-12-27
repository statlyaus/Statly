# Statly Companion: Chrome Extension (Manifest V3)

Year-round browser companion for **Statly AFL 9-Cat Fantasy**:

1. **1-Click League Migration (Pre-season):** On any AFL Fantasy Draft, SuperCoach Draft, or Ultimate Footy ladder/teams page, click **Import this page’s league** in the toolbar popup to pre-fill `/leagues/new` with your league name, ladder order, Ghost Teams, and Reigning Premier / Wooden Spoon badges (with a 1-click AI screenshot fallback if a site renders non-table markup).
2. **9-Cat Value & League Availability Badges (All season):** Automatically annotates full `"First Last"` AFL player names on **FootyWire**, **AFL.com.au**, **DFS Australia**, and **FanFooty** with their Statly 9-Cat rank, standout categories, and whether they are on your team, owned, on waivers, or a free agent in your active league. A name two AFL players share gets no badge.
3. **Live Weekend H2H Matchup Popup:** Shows your live round category score (`5-3-1`) and top 3 closest swing categories without leaving the page you are reading.

## Local Development (`Load unpacked`)

1. Open `chrome://extensions` in Chrome, Brave, Arc, or Edge.
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and select this `extension/` directory (no build step required).
4. Click the **Statly Companion** toolbar icon and click **Connect** to link your browser session at `/companion/connect`.
