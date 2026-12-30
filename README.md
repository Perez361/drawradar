# DrawRadar

Picks the football matches most likely to end in a draw: a Top 10 every day, with the best of
them marked as Best 5 and Best 3. The Best 3 also get a correct score, 0-0 or 1-1. Every pick and
its result is kept, and the model keeps learning from finished matches.

## What to expect

Draws are hard to predict. This is what the daily job scored when it was replayed over four full
past seasons (2021/22, 2022/23, 2023/24 and 2025/26) using only what was known before each match:

| | Picks that were draws | Days with at least one draw |
|---|---|---|
| Best 3 | 33% | 65% |
| Best 5 | 32% | 78% |
| Top 10 | 31% | 87% |
| A random match | about 26% | |

If a change to the model claims 50% or more, check it for a mistake before believing it.

**Correct score:** the tip is right in about 1 of 6 matches. Of 7,200 Best 3 picks since 2010, 16% ended 1-1
and 12% ended 0-0. Which one is likelier depends on the league. Below about 2 goals per match, as in
Senegal, Ethiopia or Tunisia, more draws end 0-0. In all others more end 1-1, whatever the odds of the match are.

## How it works

`/api/trigger-predictions` runs twice a day, at about 23:00 UTC (for tomorrow) and 05:00 UTC (for
today). Each run:

1. saves the results of earlier picks, and of matches saved on `/check`
2. re-learns the model from every finished match, once there are 25 new ones. For about 80 leagues it
   starts from how often their last 600 matches ended in a draw (`PAST_RESULTS` in `lib/leagues.ts`)
3. looks up bookmaker prices for the next match day
4. saves the 10 most likely draws, and a correct score for the best 3. At most 3 come from one league, and at
   most 2 of the Best 3

| File | What it does |
|---|---|
| `lib/daily-job.ts` | The four steps above |
| `lib/draw-model.ts` | Turns bookmaker prices into a draw chance, and learns from results |
| `lib/picks.ts` | Chooses and ranks the picks |
| `lib/score-tip.ts` | Chooses the correct score of the Best 3 |
| `lib/leagues.ts` | The leagues we follow. Add one here |
| `lib/source-odds-api.ts` | The main source, [The Odds API](https://the-odds-api.com): 39 leagues |
| `lib/source-bsd.ts` | The second source, [Bzzoiro Sports Data](https://sports.bzzoiro.com): 25 more leagues, including Morocco, Tunisia, Nigeria and Angola, and the CAF Champions League |
| `lib/source-oddspapi.ts` | The third source, [OddsPapi](https://oddspapi.io): leagues from all over the world that the first two do not have, such as Ghana, Algeria and Iran |
| `lib/more-prices.ts` | Asks KickoffAPI for all odds of the 20 likeliest draws of OddsPapi, because one bookmaker alone can be off, and of 16 favourites for the tickets |
| `lib/convert.ts`, `app/convert/` | Converts booking codes between SportyBet, MSport and betPawa. The first two only answer a real browser, so the add-on or a bookmark asks them |
| `lib/betpawa.ts`, `lib/pawa-bets.ts` | betPawa's codes, which our server can read and make, and which of its bets is which at the others |
| `lib/tickets.ts`, `lib/save-tickets.ts` | The daily tickets on `/tickets`: total odds of about 2, 3, 4 and 5, as a mix of the bets in `lib/bets.ts`. They use the matches and scores the job already has |
| `lib/world-scores.ts` | The free sources for scores of nearly every league in the world: [KickoffAPI](https://kickoffapi.com), and [GOAL API](https://goal-api.com) for what it does not have |
| `lib/team-names.ts` | Recognises the same match in two sources that write the team names differently |
| `lib/typed-matches.ts`, `lib/my-matches.ts` | Matches typed in on `/check`: reading them, saving them and filling in their scores |
| `lib/booking.ts` | Reads SportyBet bookings: codes, pictures, screenshots, and the slip from the Chrome add-on or the iPhone bookmark |
| `addon/` | The Chrome add-on that brings the games of a SportyBet code to `/check` |
| `app/manifest.ts`, `public/sw.js` | Put DrawRadar in the share menu of Android phones |
| `supabase/setup.sql` | The database tables |

## Checking matches by hand

Leagues without a data source can still be checked: `/check` takes the draw odds from any bookmaker
and gives the draw chance from the same model. Matches can be typed, pasted from a bookmaker's page, or
come from a SportyBet booking. If we have our own odds for a booked match, those are used, because they are
for home, draw and away.

### SportyBet codes

A code like `B7K2QX` does not say which games are in it. Only SportyBet knows, and it has no public service
for that. So a code is always opened at SportyBet, in the visitor's own app or browser:

- **Android phone:** type the code on `/check` to open it in SportyBet. Then share the booking picture, or
  screenshots of the slip, and choose DrawRadar. For that, install the site once: in Chrome tap ⋮, then
  **Add to Home screen**, then **Install**.
- **iPhone:** a website cannot be in the share menu there, so a bookmark brings the games back. `/check` shows
  iPhones how to make it once. When SportyBet shows the games, tap the address bar and then the bookmark. It
  is a small program (`bookmarkFor` in `lib/booking.ts`) that reads the slip on the open page and passes it to
  `/check` in the address. It works in Safari, not in the SportyBet app.
- **Computer:** with the add-on, the games appear on `/check` a few seconds after typing the code. In Chrome
  or Edge open `chrome://extensions`, switch on **Developer mode**, press **Load unpacked** and choose a copy
  of the folder `addon`. The folder has to stay where it is. The add-on opens the code in a new tab, reads the
  slip and closes the tab. It leaves the slip you had as it was, and never signs in or bets.
- **Anything else:** save the picture or a screenshot, and add it on `/check`.

Pictures are read in the browser with [Tesseract](https://github.com/naptha/tesseract.js) and are not sent
anywhere.

The site owner can also sign in there, with the `CRON_SECRET`, to save matches and see how many of
them end in a draw. The daily job fills in the scores of most leagues in the world, and the owner types
in the others. It only fills in a score when it is certain which match it is. Saved matches are not
shown to visitors, do not count in the track record, and the model does not learn from them.

## Setup

1. **Database:** open Supabase → SQL Editor, paste all of `supabase/setup.sql` and press Run.
2. **Settings:** in Vercel → Settings → Environment Variables, add the ones below, then redeploy.
3. **Check:** open `/admin` on your site and enter your `CRON_SECRET`. It shows anything that is
   missing, and **Run update now** creates the first picks.

| Name | Where to find it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API keys. Keep it secret |
| `ODDS_API_KEY` | Free from [the-odds-api.com](https://the-odds-api.com) (500 credits a month) |
| `BSD_API_TOKEN` | Optional. Free from [sports.bzzoiro.com](https://sports.bzzoiro.com). Without it, its leagues and cups are left out |
| `ODDSPAPI_KEY` | Optional. Free from [oddspapi.io](https://oddspapi.io) (250 requests a month). Without it, most African and other smaller leagues are left out |
| `KICKOFF_API_KEY` | Optional. Free from [kickoffapi.com](https://kickoffapi.com) (100 requests a day, about 40 per update are used at most, and 15 are always kept for scores). Without this and `GOAL_API_KEY`, the scores of OddsPapi's leagues cost a request each |
| `GOAL_API_KEY` | Optional. Free from [goal-api.com](https://goal-api.com) (1,000 requests a day). Gives the scores that KickoffAPI does not have |
| `CRON_SECRET` | Any long random text you choose. It is also the password for `/admin` and for saving matches on `/check` |

Copy every key in full. Many websites show it with dots, like `abc••••`, and a copy of that does not work.
The admin page says so.

## Good to know

- **Credits:** the free 500 credits a month are enough. The job spreads them over the month, and
  skips the leagues with the fewest draws first if they run short.
- **Three sources:** each league gets its odds from one source only, so no match is counted twice.
  OddsPapi has leagues that we already get elsewhere too. Those are recognised by their matches and
  left out. If one source fails, the others still work and `/admin` shows the problem.
- **Results:** Bzzoiro, KickoffAPI and GOAL API give these for free, in that order. Their matches have
  other ids and other team names, so they are found by country, kick-off and teams, and left out when
  that is not certain. Only for a pick that none of them has, the job pays The Odds API or OddsPapi.
- **"Powered by KickoffAPI":** this link in the footer is a condition of their free plan. Please keep it.
- **OddsPapi's requests:** the free 250 a month are about 8 a day. One gives the list of matches and one
  gives the prices of 5 leagues, so the job looks up each match day once and starts with the leagues that
  usually draw the most. A result costs one too. Without KickoffAPI and GOAL API, a day only gets as many
  picks from these leagues as there are requests for their results.
- **Vercel Hobby plan:** scheduled jobs may run at most once a day each, and items in `crons` in
  `vercel.json` may only contain `path` and `schedule`. Anything else makes Vercel reject the
  whole deployment, and the site quietly stays on the old version.
- **Supabase free plan:** projects are paused after about a week without activity. The daily job
  keeps yours awake. If it was ever off for longer, restore the project in the Supabase dashboard.
- **API-Football:** do not use its free plan from Vercel. It suspends free accounts that are used
  from shared cloud addresses.

## Development

```bash
npm install
npm run dev
```

```bash
npm test
```
