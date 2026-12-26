// The Odds API's part of the daily job. Its credits are limited, so every paid request is
// checked against the budget first.

import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, startOf } from './dates'
import { must, type PickRow } from './db'
import { combineBookmakers } from './draw-model'
import { LEAGUES } from './leagues'
import { finalScore, OddsApi, OddsApiBlocked, ODDS_COST, pricesOf, RESULTS_COST, type FixtureResult } from './odds-api'
import {
  inBatches,
  knownMatches,
  MATCH_MS,
  MIN_BOOKMAKERS,
  priced,
  savePrices,
  saveScores,
  type MarketUpdate,
  type OurMatch,
  type Settled,
} from './save-matches'

/** One odds request covers a league's matches for this many days. */
const PRICE_DAYS = 3

export type CanSpend = (credits: number) => boolean

export const isOddsApiLeague = (league: string) => league in LEAGUES && LEAGUES[league].bsdId === undefined

/** Pays for results only where a pick still has none, because Bzzoiro's free results come first. */
export async function saveOddsApiResults(
  supabase: SupabaseClient,
  api: OddsApi,
  canSpend: CanSpend,
  now: Date,
): Promise<Settled> {
  const waiting: PickRow[] = await must(
    supabase.from('draw_picks').select('*').is('outcome', null).lte('kickoff', now.toISOString()),
  )
  const total: Settled = { settled: 0, draws: 0 }

  for (const league of new Set(waiting.map((p) => p.league).filter(isOddsApiLeague))) {
    // Wait until all of the league's picks are over, so its results are only paid for once.
    const stillPlaying = waiting.some((p) => p.league === league && now.getTime() - Date.parse(p.kickoff) < MATCH_MS)
    if (stillPlaying || !canSpend(RESULTS_COST)) continue

    let results: Map<string, FixtureResult>
    try {
      results = new Map((await api.results(league)).map((r) => [r.id, r]))
    } catch (error) {
      if (error instanceof OddsApiBlocked) throw error
      console.error('[daily-job]', error)
      continue
    }
    const scoreOf = (match: OurMatch) => {
      const result = results.get(match.id)
      return result ? finalScore(result) : null
    }
    const { settled, draws } = await saveScores(supabase, [league], scoreOf, now)
    total.settled += settled
    total.draws += draws
  }
  return total
}

export async function lookUpOddsApiPrices(
  supabase: SupabaseClient,
  api: OddsApi,
  leagues: string[],
  date: string,
  now: Date,
  canSpend: CanSpend,
): Promise<MarketUpdate> {
  const from = new Date(Math.max(now.getTime(), startOf(date).getTime()))
  const endOfDay = startOf(addDays(date, 1))

  // Free: which leagues play that day?
  const fixtures = new Map<string, string>()
  const checked = new Set<string>()
  await inBatches(leagues, 5, async (league) => {
    try {
      for (const f of await api.fixtures(league, from, endOfDay)) {
        const kickoff = Date.parse(f.commence_time)
        if (kickoff > now.getTime() && kickoff < endOfDay.getTime()) fixtures.set(f.id, league)
      }
      checked.add(league)
    } catch (error) {
      if (error instanceof OddsApiBlocked) throw error
      console.error('[daily-job]', error)
    }
  })

  const known = await knownMatches(supabase, date, isOddsApiLeague)
  const knownIds = new Set(known.map((m) => m.id))
  const usualDraw = (league: string) => LEAGUES[league].usualDraw ?? 0.25
  const missing = [...new Set([...fixtures].filter(([id]) => !knownIds.has(id)).map(([, league]) => league))].sort(
    (a, b) => usualDraw(b) - usualDraw(a),
  )

  // Paid: prices for the leagues we do not have yet, the most draw-friendly ones first.
  const affordable = missing.filter((_, i) => canSpend((i + 1) * ODDS_COST))
  await inBatches(affordable, 5, async (league) => {
    try {
      const matches = await api.odds(league, from, startOf(addDays(date, PRICE_DAYS)))
      await savePrices(
        supabase,
        matches.flatMap((m) => {
          const price = combineBookmakers(pricesOf(m), MIN_BOOKMAKERS)
          if (!price || Date.parse(m.commence_time) <= now.getTime()) return []
          return [priced({ id: m.id, league, kickoff: m.commence_time, home: m.home_team, away: m.away_team }, price)]
        }),
      )
    } catch (error) {
      if (error instanceof OddsApiBlocked) throw error
      console.error('[daily-job]', error)
    }
  })

  return {
    leaguesSkipped: missing.length - affordable.length,
    cancelled: new Set(known.filter((m) => checked.has(m.league) && !fixtures.has(m.id)).map((m) => m.id)),
  }
}
