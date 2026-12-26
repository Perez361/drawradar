// OddsPapi's part of the daily job. The free plan has only 250 requests a month, about 8 a day:
//
//   1 for the list of matches
//   1 for the result of each pick
//   1 for the prices of 5 leagues
//
// So this is done once for each match day, results come first, and a day only gets as many picks from
// these leagues as there will be requests for their results.

import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, daysLeftInMonth, utcDate } from './dates'
import { must, type MatchRow, type PickRow } from './db'
import { combineBookmakers } from './draw-model'
import { isOddsPapiLeague, ODDSPAPI_KEYS, oddsPapiLeague } from './leagues'
import { FINISHED, LEAGUES_PER_REQUEST, OddsPapiBlocked, UPCOMING, type OddsPapi, type OddsPapiMatch } from './oddspapi'
import {
  knownMatches,
  MATCH_MS,
  priced,
  savePrices,
  saveScores,
  type Score,
  type Settled,
} from './save-matches'

const FREE_PLAN_REQUESTS = 250
/** How far back a pick can still get its result. */
const LOOK_BACK_DAYS = 7
/** Enough matches to know what is usual in every league. Supabase returns at most this many. */
const RECENT_MATCHES = 1000
/** The draw chance we expect in a league we have not seen yet. It is what African leagues often have. */
const NEW_LEAGUE_DRAW = 0.32

const ID_START = 'oddspapi-'
const idOf = (match: OddsPapiMatch) => ID_START + match.fixtureId

/** Every day gets an equal share of the requests that are left, so they last until the 1st. */
function shareOfToday({ requestsLeft, requestsSpent }: OddsPapi, now: Date): number {
  return requestsLeft === null ? FREE_PLAN_REQUESTS / 31 : (requestsLeft + requestsSpent) / daysLeftInMonth(now)
}

/** How many of a day's picks can come from these leagues, with 2 requests kept for the list and for prices. */
export function affordablePicks(api: OddsPapi | null, now: Date): number {
  return api ? Math.max(0, Math.floor(shareOfToday(api, now)) - 2) : 0
}

/** Saves the results of earlier picks. The other matches go without, because each result costs a request. */
export async function saveOddsPapiResults(
  supabase: SupabaseClient,
  api: OddsPapi,
  date: string,
  now: Date,
): Promise<Settled> {
  if (await isDone(supabase, api, date)) return { settled: 0, draws: 0 }
  const picks: PickRow[] = await must(
    supabase
      .from('draw_picks')
      .select('*')
      .is('outcome', null)
      .like('league', ODDSPAPI_KEYS)
      .lte('kickoff', new Date(now.getTime() - MATCH_MS).toISOString())
      .order('kickoff'),
  )
  if (!picks.length) return { settled: 0, draws: 0 }

  const oldest = addDays(utcDate(now), -LOOK_BACK_DAYS)
  const from = picks[0].pick_date < oldest ? oldest : picks[0].pick_date
  const matches = new Map((await api.matches(from, addDays(date, 1))).map((m) => [idOf(m), m]))
  const isFinished = (id: string) => matches.get(id)?.statusId === FINISHED

  const scores = new Map<string, Score>()
  for (const { match_id: id } of picks.filter((p) => isFinished(p.match_id))) {
    try {
      const score = await api.score(id.slice(ID_START.length))
      if (score) scores.set(id, score)
    } catch (error) {
      if (error instanceof OddsPapiBlocked) break
      console.error('[daily-job]', error)
    }
  }
  // A finished match can still get its score in a later run. Only one that was not played is given up.
  const leagues = [...new Set(picks.map((p) => p.league))]
  return saveScores(supabase, leagues, (m) => scores.get(m.id) ?? null, now, (m) => !isFinished(m.id))
}

/** Returns how many leagues were added, or null if there was nothing to do. */
export async function lookUpOddsPapiPrices(
  supabase: SupabaseClient,
  api: OddsPapi,
  date: string,
  now: Date,
): Promise<{ added: number; skipped: number } | null> {
  if (await isDone(supabase, api, date)) return null

  const names = new Set<string>()
  const leagues = new Map<number, { key: string; matches: OddsPapiMatch[] }>()
  for (const m of await api.matches(date, addDays(date, 1))) {
    const isNext = m.statusId === UPCOMING && m.startTime.startsWith(date) && Date.parse(m.startTime) > now.getTime()
    if (!isNext || !m.hasOdds) continue
    names.add(`${m.categoryName}: ${m.tournamentName}`)
    const key = oddsPapiLeague(m.categoryName, m.tournamentName)
    if (!key) continue
    const league = leagues.get(m.tournamentId) ?? { key, matches: [] }
    league.matches.push(m)
    leagues.set(m.tournamentId, league)
  }
  // The names are OddsPapi's own. This is the place to look one up before adding it to lib/leagues.ts.
  console.info(`[daily-job] Leagues OddsPapi has prices for on ${date}: ${[...names].sort().join(' | ')}`)

  const usualDraw = await usualDraws(supabase)
  const order = [...leagues].sort(
    ([, a], [, b]) => usualDraw(b.key) - usualDraw(a.key) || b.matches.length - a.matches.length,
  )

  const requests = Math.max(1, Math.ceil(shareOfToday(api, now)) - api.requestsSpent)
  const affordable = order.slice(0, requests * LEAGUES_PER_REQUEST)
  const added = new Set<string>()
  const failures: unknown[] = []
  for (let i = 0; i < affordable.length; i += LEAGUES_PER_REQUEST) {
    const batch = affordable.slice(i, i + LEAGUES_PER_REQUEST)
    try {
      const prices = await api.prices(batch.map(([id]) => id))
      const rows = batch.flatMap(([, league]) =>
        league.matches.flatMap((m) => {
          const price = prices.get(m.fixtureId)
          const market = price && combineBookmakers([price])
          if (!market) return []
          const match = { id: idOf(m), league: league.key, kickoff: m.startTime, home: m.participant1Name, away: m.participant2Name }
          return [priced(match, market)]
        }),
      )
      await savePrices(supabase, rows)
      for (const { league } of rows) added.add(league)
    } catch (error) {
      if (error instanceof OddsPapiBlocked) throw error
      failures.push(error)
      console.error('[daily-job]', error)
    }
  }
  // Losing a few leagues is no reason to stop. Losing all of them is a real problem.
  if (failures.length && !added.size) throw failures[0]
  return { added: added.size, skipped: order.length - affordable.length }
}

/** True when this match day has been looked up already, or when there are no requests left. */
async function isDone(supabase: SupabaseClient, api: OddsPapi, date: string): Promise<boolean> {
  return !api.requestsLeft || (await knownMatches(supabase, date, isOddsPapiLeague)).length > 0
}

/** The average draw chance of a league so far. */
async function usualDraws(supabase: SupabaseClient): Promise<(league: string) => number> {
  const rows: Array<Pick<MatchRow, 'league' | 'fair_draw'>> = await must(
    supabase
      .from('draw_matches')
      .select('league, fair_draw')
      .like('league', ODDSPAPI_KEYS)
      .order('kickoff', { ascending: false })
      .limit(RECENT_MATCHES),
  )
  const totals = new Map<string, { sum: number; matches: number }>()
  for (const { league, fair_draw } of rows) {
    const total = totals.get(league) ?? { sum: 0, matches: 0 }
    totals.set(league, { sum: total.sum + fair_draw, matches: total.matches + 1 })
  }
  return (league) => {
    const total = totals.get(league)
    return total ? total.sum / total.matches : NEW_LEAGUE_DRAW
  }
}
