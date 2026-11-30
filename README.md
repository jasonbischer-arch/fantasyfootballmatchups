# The Sports Mattress

Fantasy football matchup charts and tools that rebuild themselves every week.
Live at **https://sportsmattress.io/**

The logo is a quilted mattress whose panels run from red (tough matchup) to green (great matchup),
the same scale used across the site.

## Pages

| Page | What it does |
|---|---|
| **Home** | Best matchups at each position, the game slate with projected team points from betting lines, usage risers, injury watch. |
| **Matchups** | The color-coded QB / RB / WR / TE matchup charts: opponent, rank (by fantasy points allowed), team projected points, last week's points allowed and to whom, plus per-game stats the defense allows. Downloadable as `.xlsx`. |
| **Start / Sit** | Compare any two players (any positions). Verdict with reasons, matchup-adjusted projection, matchup rank, usage, injuries. |
| **My Team** | Enter your roster (saved in your browser) and get the best lineup for the week. Supports 3 WR, 2 flex and superflex. |
| **Trade Analyzer** | Put players on each side of a trade and get a verdict: rest-of-season and playoff value (schedule, injuries and 2-for-1 depth included), a value meter, reasons, and players to ask for to balance it. Each player gets a card with trade timing (sell high / buy low), hot or cold form, usage trends, boom/bust rate, touchdown dependence and the next 4 and playoff opponents, plus a color-coded head-to-head table. |
| **Players** | Snap %, target share, air yards share, WOPR, rush share, red-zone opportunities, per-game volume, and next opponent for every fantasy-relevant player. Click anyone for a game log and chart. |
| **Schedule** | Rest-of-season strength of schedule by position: each week's opponent colored by how much it allows, with next-4, rest-of-season and Weeks 15–17 (fantasy playoffs) averages. |
| **Teams** | Projected points, spread, total, points scored/allowed, plays per game, pass rate, neutral-situation pass rate, pass rate over expected, red-zone plays. |

Scoring format (PPR / Half PPR / Standard) switches everywhere from the header.

## Accounts

Optional free accounts run on [Supabase](https://supabase.com/) (project `the-sports-mattress`). The site stays a
static GitHub Pages site; the browser talks to Supabase directly.

- **What's saved:** profile (display name), settings (scoring format, league size, superflex), teams (several per
  account, each with a roster and lineup format), saved trades and a watchlist. Logged-out visitors keep using
  browser-only storage, and a team built before signing up is imported on first login.
- **Security:** every table has row level security so users can only read and change their own rows. The anon key in
  `build.py` is meant to be public. `delete_my_account()` lets a signed-in user delete their own account.
- **Sessions** persist in the browser and refresh automatically, so users stay logged in until they log out.
- **Email:** Supabase's built-in mailer only sends to your Supabase team's addresses and is rate-limited. Before
  launch, either turn off **Authentication → Sign In / Providers → Email → Confirm email**, or set up custom SMTP
  (Authentication → Emails → SMTP Settings, e.g. with Resend or Postmark). Password-reset emails need custom SMTP.
- Set **Authentication → URL Configuration → Site URL** to the site's address so email links come back to it.
- `template/assets/vendor/supabase-2.119.0.js` is the Supabase browser client (MIT), hosted with the site.

## League imports (Sleeper, ESPN, Yahoo, paste)

**My Team** and **Your Account** have an "Import your team" box with four tabs:

| Tab | How it works | Stays in sync |
|---|---|---|
| **Sleeper** | Sleeper username (no password) → pick a league. Browser calls Sleeper's public API. | Automatically (when opened, at most every 15 min) + **Sync now** |
| **ESPN** | League link or ID → pick your team. Browser calls ESPN's API. Public leagues always work; private ones work when the visitor is logged in to ESPN in that browser and third-party cookies are allowed. | Automatically + **Sync now** |
| **Yahoo** | **Connect Yahoo** → log in on Yahoo → pick leagues. Needs the Yahoo app from `docs/yahoo-setup.md`; the `yahoo` Supabase function swaps the login code for the leagues and stores nothing. | **Update from Yahoo** (logs in again) |
| **Paste** | Copy a roster from any site; player names are recognized in the browser. | No |

- Imports bring the roster, the league's exact lineup slots (superflex, RB/WR and WR/TE flex too), scoring and league size.
- Signed in, each league is its own saved team (re-importing updates it). Logged out, the import fills this browser's roster.
- **Trade Analyzer:** with a linked team, pick a trade partner from the league and add their players with one tap.
- **Unlink** keeps the roster and allows hand edits.
- Player matching: `build.py` adds each player's Sleeper ID (`sl`, from Sleeper's player list, downloaded at most daily)
  and ESPN ID (`es`, from nflverse). Yahoo and pasted names are matched by name, position and team.
- Database: `teams.provider`, `provider_league_id`, `provider_team_id`, `provider_synced_at` (the older `sleeper_*`
  columns are kept for the first Sleeper imports); `profiles.sleeper_username`, `sleeper_user_id`. League lineups are
  stored as `c:QB,RB,…`.

## Data

All free from [nflverse](https://github.com/nflverse/nflverse-data), no API keys: weekly player stats,
schedules and betting lines, depth charts, injury reports, snap counts, and play-by-play (for red-zone
usage and team tendencies).

## How it updates

`.github/workflows/update.yml` rebuilds and publishes the site to GitHub Pages every
**every day at 5am** (US Eastern), and on every push to `main`.
To rebuild by hand: **Actions → Update matchup charts → Run workflow** (you can force a week).

## Sports Mattress Pro (paywall)

- **Plans:** $10/month or $90/year, via **Stripe Checkout**. Perks: sports betting picks, the Pro team dashboard, preseason draft kits, no ads.
- **`/pro/` is the all-in-one Pro hub**, with a section bar (Sports betting · Your team · Start / Sit · Trade):
  - *Sports betting:* last 10, all-time record and today's picks.
  - *Your team:* the player cards below.
  - *Start / Sit (Pro extras):* preloaded with the team's closest lineup call; adds a win chance (normal model of each
    player's projection and weekly swing), floor/ceiling (20th/80th percentile weeks, matchup-adjusted), boom/bust
    rates, weather, last-3 usage and next week's matchup side by side, and every close call on the roster (within
    3 points) to load with one tap.
  - *Trade (Pro extras):* multi-player builder from the roster, with the verdict plus lineup impact (this week's best
    lineup and rest-of-season lineup per week, before → after), trade value and playoff points; sell-high and
    don't-sell-low tips; and buy-low targets for the weakest starting spot, each with a suggested player to offer.
    Opens in the full Trade Analyzer.
  - Without Pro every section is a glimpse: picks blurred, the start/sit verdict without its reasons, one sell-high
    tip, 2 of the player cards, with "Unlock with Pro" on each.
- **Player cards:** the Pro team dashboard for the linked team (My Team / Sleeper / ESPN / Yahoo / paste). Each player gets a
  start/sit call and projection, this week's and next week's matchup (rank vs position), form (hot/cold), team total,
  snap share, target/air yards/rush share with last-3 trends and red-zone chances; plus a team summary. Without Pro it
  shows 2 players and locks the rest behind the plans.
- **How access works:** `public.subscriptions` (one row per user) is written only by the `stripe-webhook` function;
  `is_pro()` is true for an active/trialing/past-due subscription that hasn't ended, or for admins.
  `supabase/functions/billing` starts checkout (creating the "Sports Mattress Pro" product and both prices in Stripe the
  first time) and opens Stripe's customer portal for cancelling.
- **Stripe setup:** only `STRIPE_SECRET_KEY` is added by hand (Supabase secrets); the billing function creates the
  webhook (secret kept in `public.stripe_settings`, server-only), the customer portal and the product/prices itself.
  See `docs/stripe-setup.md`.

## Ads (Google AdSense)

- Every page's `<head>` has the AdSense script (`ADSENSE_CLIENT` in `build.py`), the `google-adsense-account` meta tag,
  and the site serves `/ads.txt`, so the site can be verified any of the three ways.
- Ad requests start **paused** on each page; `adsDecide()` in `app.js` resumes them once the visitor is known not to be
  Pro (signed out, or a free account). Pro members never get ads. Consent Mode keeps ad storage denied, so Google serves
  non-personalized ads. Ads appear only after AdSense approval and turning on Auto ads or adding ad units.

## Forum

- **Forum** (`/forum/`, old `/blog/` and `/news/` addresses redirect): threads are **Articles**, **Stats** or **Advice**
  questions, with replies. Anyone can read; any signed-in member can start a thread or reply.
- **Approval:** members' new threads, edits and replies are held as *pending* until an admin approves them at
  `/moderate/` (admins see a "Review N" badge in the header). Rejections can include a reason the author sees.
  The database enforces this (`posts_guard` / `replies_guard` triggers and row level security): members can't
  publish, can't edit others' posts, and their author name always comes from their profile. Max 5 pending threads and
  10 pending replies per member. Admin posts and replies go live right away.
- Members' links get `rel="ugc nofollow"`; their images go to `blog/members/<user id>/` in storage.
- Every build (every 3 hours) pre-renders `/forum/<slug>/` with the thread, approved replies, BlogPosting or
  DiscussionForumPosting data and "More threads" links, and updates the sitemap and the RSS feed (`/forum/feed.xml`).
- **Admins** are rows in `public.admins` (Supabase dashboard/SQL only).

## Sports Betting (reverse line movement)

- `/sports-betting/` (old `/gambling/` redirects): today's plays are for **Pro** members. Free accounts get **5 views**
  (`betting_access()` counts them; a visit within 30 minutes of the last counted one is free), and the `betting_games`
  table is only readable by Pro or during a counted view (`betting_allowed()`). Signed-out visitors see the record and
  results with a sign-up prompt; free members who've used their views see the Pro plans.
- The model: fade any team with **more than 65% of the public bets** whose spread moved **in its favor** from the open
  (e.g. Bengals −5 → −3 with 68% of bets: take the opponent +3). Thresholds are `RLM` in `app.js`.
- Shows **today's plays** (games kicking off today, Eastern time; the model runs about an hour before each game), the record (all-time baseline `RLM_HISTORY`: W-L-P NFL 384-322-31, NCAAF 704-402-20, plus every play graded on the site),
  the **last 10** as green W / red L (seeded with `RLM_LAST_BASE`, oldest → newest, then each graded play is added),
  this week's plays, a watch list and graded results.
- The sign-up screen shows the live last 10 and all-time record (from `rlm_results()`, a database function that
  returns only graded results, with the same 65% / 0.5-point rule as `RLM`) plus the bankroll-discipline note, which also
  appears at the bottom of the members' page.
- **Recent results:** the last 10 graded plays (bet, final score, W/L/P), newest first, visible to everyone through
  `rlm_recent()` (finished games only). Signed-out visitors see a members-only prompt where today's plays would be.
- A profit box shows roughly what flat $100 bets would be up all-time and over the last 10 (figured at -110, pushes $0; `UNIT`, `ODDS` in `app.js`), from the live record.
- Admins add and edit games on the page ("Add a game"): either a **model** entry (public side, bets %, opening and
  current line) or a **direct play** (pick and line), for a **spread** or a **total** (over/under). For totals the
  model fades an Over that's at 65%+ when the total drops (or an Under when it rises). Kickoffs show in Eastern time. Plays are graded automatically against the current spread once
  a final score is entered; pushes don't count toward the record or the last 10.
- Public betting percentages aren't pulled automatically: Action Network and SportsBettingDime don't offer them for
  reuse, so that needs a licensed data source or manual entry.

## Reliability, off-season and keep-alive

- **Retries and fallback:** every download is retried with growing waits. The workflow caches the last run's
  downloads, so if a source is still down the build uses yesterday's copy (listed in `data.json` as `staleSources`).
- **Alerts:** if a scheduled update fails, uses stale data, or the Supabase keep-alive fails, the workflow opens a
  GitHub issue labeled `site-update-alert` (GitHub emails you) and closes it after the next good run. A failed build
  never replaces the live site.
- **Season detection:** the season is the latest one with finished regular-season games, read from the schedule.
  After Week 18 the site switches to **off-season mode**: final defense rankings, season leaders, full-season trade
  values and "returns in Week 1" notices, with next season's kickoff date once the schedule is published. It moves to
  the new season automatically once its first games are final. To preview it: `python build.py --season 2025`.
- **Supabase keep-alive:** each scheduled run makes one small read from the database so the free project never pauses.

## Security and performance

- **Database:** row level security on every table; signed-out visitors can only read published forum content and call
  the public record functions (`rlm_results`, `rlm_recent`) and the newsletter `subscribe`/`unsubscribe`. Unused table
  privileges (truncate, trigger, references, and every write for `anon`) are revoked; server-only tables (`admins`,
  `stripe_settings`, `subscribers`, `marketing_tokens`) have no API access; internal functions are signed-in only, and
  trigger functions aren't callable at all. One RLS policy per role and action.
- **Pages:** a Content Security Policy meta tag (`object-src 'none'; base-uri 'self'; form-action 'self'`) and a
  referrer policy; everything user-written is escaped or run through DOMPurify; members' links are `ugc nofollow`.
- **Speed:** `build.py` minifies `app.js` and `app.css` with esbuild (via `npx`, skipped with `MINIFY=0` or if npx
  is missing); Markdown and DOMPurify load only on forum threads and the editor; Supabase is preconnected.

## Run it locally

```bash
pip install -r requirements.txt
python build.py            # upcoming week
python build.py --week 12  # or a specific week
cd site && python -m http.server 8000
```

Then open http://localhost:8000. The page loads `data.json`, so open it through a local server
rather than double-clicking the file.

## Files

- `build.py` downloads the data and writes `site/` (`index.html`, `data.json`, `assets/`, `.xlsx` files).
- `template/index.html` is the page shell; `template/assets/app.js` renders every page; `app.css` is the design;
  `logo.svg` and `mark.svg` are the logo and icon.

## Domain and SEO

- The site is served at **https://sportsmattress.io/** (Porkbun DNS → GitHub Pages; `www` redirects to the bare domain).
  `SITE_URL` in `build.py` must match it.
- Every page has a real URL (`/qb/`, `/trade/`, `/players/` …). `build.py` writes one HTML file per page with its own
  title, description, canonical link, Open Graph / Twitter tags and crawlable fallback content; old `/#page` links
  redirect. Account pages (`/login/`, `/account/` …) are `noindex`.
- `sitemap.xml`, `robots.txt`, a real `404.html`, `favicon.ico`, `site.webmanifest` and JSON-LD structured data
  (WebSite, Organization, WebApplication on the home page; breadcrumbs elsewhere) are generated on every build.
- **Player pages** (`/player/<name>/`, every fantasy-relevant player) and **team pages** (`/team/<abbr>/`) are pre-built
  with a written summary, usage, game log and upcoming schedule, so searches like "Ja'Marr Chase matchup" can land on them.
  Player names across the site link to these pages (and still open the quick panel on click).
- In season, each player page is aimed at "start or sit [player] week N" searches: the title, description and headline ask
  that question, and a **Week N verdict** box answers it (Start / Flex or Streamer / Sit) from the same projection as the
  Start/Sit tool, ranked against every player at his position (`START_LINES` in `build.py` and `app.js` set the cutoffs).
  `/start-sit/` adds a Week N cheat sheet that links to every player page. URLs stay the same week to week.
- `/qb/`, `/rb/`, `/wr/`, `/te/` include the full matchup table in the page HTML for search engines.
- `template/assets/og.png` is the share image; `icon-*.png` are the app icons.

## Tweaking

In `build.py`:

- `DEPTH_SHOWN`: players listed per team on the matchup charts (QB 1, RB 2, WR 3, TE 2).
- `COMMITTEE_SHARE`: a backup RB/TE is listed when he scores at least this share of the starter's points over the last 3 games.
- `COLUMNS`: defensive stats shown per position.
- `fantasy_points()`: the scoring rules (4 pt passing TD by default).

In `template/assets/app.js`:

- `project()`: the start/sit projection (60% season, 40% last 3 games, matchup effect halved and capped at ±25%).
- `SLOT_SETS`: lineup formats on My Team.
- `PLAYOFF_WEEKS`: weeks highlighted on the schedule and valued separately in the Trade Analyzer.
- `rosValue()`, `DEPTH_WEIGHTS`, `timingOf()`: the Trade Analyzer's value model and buy/sell signals.
