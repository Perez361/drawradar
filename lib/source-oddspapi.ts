// OddsPapi's part of the daily job. The free plan has only 250 requests a month, about 8 a day:
//
//   1 for the list of matches
//   1 for the prices of 5 leagues
//   1 for the result of a pick that no free source has
//
// So this is done once for each match day, and results come first. Without a free source for scores every
// result costs a request, and then a day only gets as many picks from these leagues as we can pay for.

import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, DAY_MS, daysLeftInMonth, utcDate } from './dates'
import { allRows, must, type MatchRow, type PickRow } from './db'
import { combineBookmakers } from './draw-model'
import { isOddsPapiLeague, leagueOf, ODDSPAPI_KEYS, oddsPapiLeague } from './leagues'
import { FINISHED, LEAGUES_PER_REQUEST, OddsPapiBlocked, UPCOMING, type OddsPapi, type OddsPapiMatch } from './oddspapi'
import { MAX_PICKS } from './picks'
import {
  knownMatches,
  MATCH_MS,
  priced,
  savePrices,
  saveScores,
  type Score,
  type Settled,
} from './save-matches'
import { findSameMatch, isSameMatch } from './team-names'

const FREE_PLAN_REQUESTS = 250
/** How far back a pick can still get its result. */
const LOOK_BACK_DAYS = 7
/** Enough matches to know what is usual in every league. */
const RECENT_MATCHES = 5000
/** The draw chance we expect in a new league. It is a bit above average, so new leagues get a turn. */
const NEW_LEAGUE_DRAW = 0.3
/** The expected chance counts as this many matches, so one strange match does not say much. */
const NEW_LEAGUE_WEIGHT = 5

const ID_START = 'oddspapi-'
const idOf = (match: OddsPapiMatch) => ID_START + match.fixtureId

/** Every day gets an equal share of the requests that are left, so they last until the 1st. */
function shareOfToday({ requestsLeft, requestsSpent }: OddsPapi, now: Date): number {
  return requestsLeft === null ? FREE_PLAN_REQUESTS / 31 : (requestsLeft + requestsSpent) / daysLeftInMonth(now)
}

/** How many of a day's picks can come from these leagues, with 2 requests kept for the list and for prices. */
export function affordablePicks(api: OddsPapi | null, now: Date, hasFreeScores: boolean): number {
  if (!api) return 0
  return hasFreeScores ? MAX_PICKS : Math.max(0, Math.floor(shareOfToday(api, now)) - 2)
}

/**
 * Pays for the results of picks that no free source has. `notOverYet` are the ones a free source knows, so
 * those get a day to come in for free.
 */
export async function saveOddsPapiResults(
  supabase: SupabaseClient,
  api: OddsPapi,
  date: string,
  now: Date,
  notOverYet: Set<string>,
): Promise<Settled> {
  if (await isDone(supabase, api, date)) return { settled: 0, draws: 0 }
  const open: PickRow[] = await must(
    supabase
      .from('draw_picks')
      .select('*')
      .is('outcome', null)
      .like('league', ODDSPAPI_KEYS)
      .lte('kickoff', new Date(now.getTime() - MATCH_MS).toISOString())
      .order('kickoff'),
  )
  const picks = open.filter((p) => !notOverYet.has(p.match_id) || now.getTime() - Date.parse(p.kickoff) > DAY_MS)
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

/** Adds leagues that the other sources do not have. Returns null if the day was already looked up. */
export async function lookUpOddsPapiPrices(
  supabase: SupabaseClient,
  api: OddsPapi,
  date: string,
  now: Date,
): Promise<{ added: number; skipped: number } | null> {
  if (await isDone(supabase, api, date)) return null

  const leagues = new Map<number, { key: string; matches: OddsPapiMatch[] }>()
  for (const m of await api.matches(date, addDays(date, 1))) {
    const key = oddsPapiLeague(m.categoryName, m.tournamentName)
    const isNext = m.statusId === UPCOMING && m.startTime.startsWith(date) && Date.parse(m.startTime) > now.getTime()
    if (!key || !isNext || !m.hasOdds) continue
    const league = leagues.get(m.tournamentId) ?? { key, matches: [] }
    league.matches.push(m)
    leagues.set(m.tournamentId, league)
  }

  // Every source has its own names for leagues, so a league we already have is recognised by its matches.
  const others = await allRows<MatchRow>((from, to) =>
    supabase
      .from('draw_matches')
      .select('*')
      .eq('match_date', date)
      .not('league', 'like', ODDSPAPI_KEYS)
      .order('id')
      .range(from, to),
  )
  const isNew = (m: OddsPapiMatch) => {
    const match = { kickoff: m.startTime, home_team: m.participant1Name, away_team: m.participant2Name }
    return !others.some((other) => isSameMatch(other, match))
  }
  const usualDraw = await usualDraws(supabase)
  const order = [...leagues]
    .filter(([, league]) => league.matches.every(isNew))
    .sort(([, a], [, b]) => usualDraw(b.key) - usualDraw(a.key) || b.matches.length - a.matches.length)

  const requests = Math.max(1, Math.ceil(shareOfToday(api, now)) - api.requestsSpent)
  const added = new Set<string>()
  let lookedUp = 0
  let problem: unknown = null
  for (let n = 0; n < requests && n * LEAGUES_PER_REQUEST < order.length; n++) {
    const batch = order.slice(n * LEAGUES_PER_REQUEST, (n + 1) * LEAGUES_PER_REQUEST)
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
      lookedUp += batch.length
    } catch (error) {
      console.error('[daily-job]', error)
      problem ??= error
      if (error instanceof OddsPapiBlocked) break
    }
  }
  // Losing a few leagues is no reason to stop. Losing all of them is a real problem.
  if (problem && !added.size) throw problem
  return { added: added.size, skipped: order.length - lookedUp }
}

/** Requests of the month that are left for results and prices. */
const KEPT_FROM_SPORTYBET = 10

/** The ids of our upcoming matches on this day that SportyBet has too. Tickets take those first. */
export async function findOnSportyBet(supabase: SupabaseClient, api: OddsPapi, date: string, now: Date): Promise<Set<string>> {
  if ((api.requestsLeft ?? 0) <= KEPT_FROM_SPORTYBET) return new Set()
  const ours = (
    await allRows<MatchRow>((from, to) =>
      supabase.from('draw_matches').select('*').eq('match_date', date).eq('status', 'scheduled').order('id').range(from, to),
    )
  ).filter((m) => Date.parse(m.kickoff) > now.getTime())
  if (!ours.length) return new Set()
  const theirs = (await api.sportyBetMatches(date, addDays(date, 1))).map((m) => ({
    kickoff: m.startTime,
    country: m.categoryName,
    home_team: m.participant1Name,
    away_team: m.participant2Name,
  }))
  return new Set(ours.filter((m) => findSameMatch({ ...m, country: leagueOf(m.league).country }, theirs)).map((m) => m.id))
}

/** True when this match day has been looked up already, or when there are no requests left. */
async function isDone(supabase: SupabaseClient, api: OddsPapi, date: string): Promise<boolean> {
  return !api.requestsLeft || (await knownMatches(supabase, date, isOddsPapiLeague)).length > 0
}

/** How likely a draw usually is in a league, from the prices we have seen so far. */
async function usualDraws(supabase: SupabaseClient): Promise<(league: string) => number> {
  const rows = await allRows<Pick<MatchRow, 'league' | 'fair_draw'>>(
    (from, to) =>
      supabase
        .from('draw_matches')
        .select('league, fair_draw')
        .like('league', ODDSPAPI_KEYS)
        .order('kickoff', { ascending: false })
        .order('id')
        .range(from, to),
    RECENT_MATCHES,
  )
  const totals = new Map<string, { sum: number; matches: number }>()
  for (const { league, fair_draw } of rows) {
    const total = totals.get(league) ?? { sum: NEW_LEAGUE_DRAW * NEW_LEAGUE_WEIGHT, matches: NEW_LEAGUE_WEIGHT }
    totals.set(league, { sum: total.sum + fair_draw, matches: total.matches + 1 })
  }
  return (league) => {
    const total = totals.get(league)
    return total ? total.sum / total.matches : NEW_LEAGUE_DRAW
  }
}
