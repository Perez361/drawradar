// OddsPapi gives us the prices of one bookmaker. If that one is off, the match is ranked wrongly. So the
// likeliest draws get the middle price of the 3 to 11 bookmakers that KickoffAPI has, which is free.
//
// On 75,000 old matches the chances were more accurate this way, and also with prices from shortly before
// kick-off. That is why every run asks again, and not only the first one of a match day.

import type { SupabaseClient } from '@supabase/supabase-js'
import { allRows, type MatchRow } from './db'
import { combineBookmakers, predictDraw, type DrawModel } from './draw-model'
import type { KickoffApi } from './kickoff-api'
import { isOddsPapiLeague, leagueOf } from './leagues'
import { MIN_BOOKMAKERS, priced, savePrices, type PricedMatch } from './save-matches'
import { findSameMatch } from './team-names'

/** Enough to find the 10 best, because the price of one bookmaker is rarely far off. */
const MATCHES_PER_RUN = 25
/** Requests of the day that are left alone, so there are always enough for the scores. */
const KEPT_FOR_SCORES = 25
/** Slow enough for their limit of 30 requests a minute, with some room for the scores. */
const PAUSE_MS = 2400
/** If the home team's chance differs by more than this, it is another match, or an old price. */
const TOO_DIFFERENT = 0.15

/** Returns how many matches got the prices of more bookmakers. */
export async function lookUpMorePrices(
  supabase: SupabaseClient,
  api: KickoffApi,
  date: string,
  model: DrawModel,
  now: Date,
  pauseMs = PAUSE_MS,
): Promise<number> {
  const matches = await allRows<MatchRow>((from, to) =>
    supabase.from('draw_matches').select('*').eq('match_date', date).eq('status', 'scheduled').order('id').range(from, to),
  )
  const chance = (m: MatchRow) => predictDraw(model, m.fair_draw, m.league)
  const likeliest = matches
    .filter((m) => isOddsPapiLeague(m.league) && Date.parse(m.kickoff) > now.getTime())
    .sort((a, b) => chance(b) - chance(a))
    .slice(0, MATCHES_PER_RUN)
  if (!likeliest.length) return 0

  const theirs = await api.matches([date])
  const rows: PricedMatch[] = []
  let failures = 0
  for (const ours of likeliest) {
    if (api.requestsLeft !== null && api.requestsLeft <= KEPT_FOR_SCORES) break
    const found = findSameMatch({ ...ours, country: leagueOf(ours.league).country }, theirs)
    if (!found) continue
    await new Promise((done) => setTimeout(done, pauseMs))
    try {
      const market = combineBookmakers(await api.prices(found.id), MIN_BOOKMAKERS)
      if (!market || Math.abs(market.fairHome - ours.fair_home) > TOO_DIFFERENT) continue
      rows.push(priced({ ...ours, home: ours.home_team, away: ours.away_team }, market))
    } catch (error) {
      console.error('[daily-job]', error)
      // One failed match is no problem. When they keep failing, the scores need the time more.
      if (++failures === 3) break
    }
  }
  await savePrices(supabase, rows)
  if (failures && !rows.length) throw new Error('KickoffAPI did not give the prices of more bookmakers.')
  return rows.length
}
