// Asks KickoffAPI for all the odds of the day's most interesting matches. One free request gives every
// bookmaker and every bet of a match. They are used for two things:
//
//   Draws    OddsPapi gives us the prices of one bookmaker. If that one is off, the match is ranked wrongly.
//            So its likeliest draws get the middle price of all bookmakers. On 75,000 old matches the chances
//            were more accurate this way, and also with prices from shortly before kick-off. That is why every
//            run asks again, and not only the first one of a match day.
//   Tickets  The matches with the clearest favourites get odds for double chance, goals and so on.

import type { SupabaseClient } from '@supabase/supabase-js'
import { readBets, type BetPrice } from './bets'
import { allRows, must, type MatchRow } from './db'
import { combineBookmakers, predictDraw, type DrawModel } from './draw-model'
import { readPriceRow, type KickoffApi } from './kickoff-api'
import { isOddsPapiLeague, leagueOf } from './leagues'
import { MIN_BOOKMAKERS, priced, savePrices, withoutDoubles, type PricedMatch } from './save-matches'
import { findSameMatch } from './team-names'

/** Enough to find the 10 best, because the price of one bookmaker is rarely far off. */
const DRAWS_PER_RUN = 20
const FAVOURITES_PER_RUN = 16
/** Requests of the day that are left alone, so there are always enough for the scores. */
const KEPT_FOR_SCORES = 15
/** Slow enough for their limit of 30 requests a minute, with some room for the scores. */
const PAUSE_MS = 2400
/** If the home team's chance differs by more than this, it is another match, or an old price. */
const TOO_DIFFERENT = 0.15

/**
 * Returns how many matches got odds. With `onlyMissing`, matches that have theirs already are not asked
 * again. The admin page's button does that, so pressing it often cannot use up the day's requests.
 */
export async function lookUpMorePrices(
  supabase: SupabaseClient,
  api: KickoffApi,
  date: string,
  model: DrawModel,
  now: Date,
  onlyMissing = false,
  pauseMs = PAUSE_MS,
): Promise<number> {
  const matches = withoutDoubles(
    await allRows<MatchRow>((from, to) =>
      supabase.from('draw_matches').select('*').eq('match_date', date).eq('status', 'scheduled').order('id').range(from, to),
    ),
  ).filter((m) => Date.parse(m.kickoff) > now.getTime())
  if (!matches.length) return 0

  const theirs = await api.matches([date])
  const known = matches.flatMap((ours) => {
    const found = findSameMatch({ ...ours, country: leagueOf(ours.league).country }, theirs)
    return found ? [{ ours, id: found.id }] : []
  })
  const drawChance = ({ ours }: (typeof known)[number]) => predictDraw(model, ours.fair_draw, ours.league)
  const favourite = ({ ours }: (typeof known)[number]) => Math.max(ours.fair_home, ours.fair_away)
  const draws = known
    .filter(({ ours }) => isOddsPapiLeague(ours.league))
    .sort((a, b) => drawChance(b) - drawChance(a))
    .slice(0, DRAWS_PER_RUN)
  const favourites = known
    .filter((m) => !draws.includes(m))
    .sort((a, b) => favourite(b) - favourite(a))
    .slice(0, FAVOURITES_PER_RUN)
  // They take turns, so both get something when there are not enough requests for all of them.
  const inTurn = draws.flatMap((m, i) => [m, ...favourites.slice(i, i + 1)]).concat(favourites.slice(draws.length))

  const prices: PricedMatch[] = []
  const bets = new Map<string, BetPrice[]>()
  let failures = 0
  for (const { ours, id } of inTurn) {
    if (onlyMissing && ours.bets?.length) continue
    if (api.requestsLeft !== null && api.requestsLeft <= KEPT_FOR_SCORES) break
    await new Promise((done) => setTimeout(done, pauseMs))
    try {
      const rows = await api.odds(id)
      const market = combineBookmakers(rows.flatMap(readPriceRow), MIN_BOOKMAKERS)
      if (!market || Math.abs(market.fairHome - ours.fair_home) > TOO_DIFFERENT) continue
      bets.set(ours.id, readBets(rows))
      if (isOddsPapiLeague(ours.league)) {
        prices.push(priced({ ...ours, home: ours.home_team, away: ours.away_team }, market))
      }
    } catch (error) {
      console.error('[daily-job]', error)
      // One failed match is no problem. When they keep failing, the scores need the time more.
      if (++failures === 3) break
    }
  }
  await savePrices(supabase, prices)
  for (const [id, prices] of bets) {
    await must(supabase.from('draw_matches').update({ bets: prices }).eq('id', id).select('id'))
  }
  if (failures && !bets.size) throw new Error('KickoffAPI did not give any odds.')
  return bets.size
}
