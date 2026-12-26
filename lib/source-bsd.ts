// Bzzoiro Sports Data's part of the daily job. It is free, so there is no budget to watch.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { BsdApi, BsdMatch } from './bsd-api'
import { DAY_MS, utcDate } from './dates'
import { must } from './db'
import { combineBookmakers } from './draw-model'
import { LEAGUES } from './leagues'
import {
  inBatches,
  knownMatches,
  MATCH_MS,
  MIN_BOOKMAKERS,
  priced,
  savePrices,
  saveScores,
  type MarketUpdate,
  type PricedMatch,
  type Score,
  type Settled,
} from './save-matches'

const LEAGUE_BY_ID = new Map(
  Object.entries(LEAGUES).flatMap(([key, league]) => (league.bsdId === undefined ? [] : [[league.bsdId, key] as const])),
)
const BSD_LEAGUES = [...LEAGUE_BY_ID.values()]

const isBsdLeague = (league: string) => LEAGUES[league]?.bsdId !== undefined
const idOf = (match: BsdMatch) => `bsd-${match.id}`

export async function saveBsdResults(supabase: SupabaseClient, api: BsdApi, now: Date): Promise<Settled> {
  const [oldest]: Array<{ kickoff: string }> = await must(
    supabase
      .from('draw_matches')
      .select('kickoff')
      .in('league', BSD_LEAGUES)
      .eq('status', 'scheduled')
      .gte('kickoff', new Date(now.getTime() - 4 * DAY_MS).toISOString())
      .lte('kickoff', new Date(now.getTime() - MATCH_MS).toISOString())
      .order('kickoff')
      .limit(1),
  )
  if (!oldest) return { settled: 0, draws: 0 }

  const scores = new Map<string, Score>()
  for (const m of await api.matches(utcDate(new Date(oldest.kickoff)), utcDate(now))) {
    if (m.status === 'finished' && m.home_score !== null && m.away_score !== null) {
      scores.set(idOf(m), { home: m.home_score, away: m.away_score })
    }
  }
  return saveScores(supabase, BSD_LEAGUES, (id) => scores.get(id) ?? null, now)
}

export async function lookUpBsdPrices(
  supabase: SupabaseClient,
  api: BsdApi,
  date: string,
  now: Date,
): Promise<MarketUpdate> {
  const upcoming = (await api.matches(date, date)).filter(
    (m) => LEAGUE_BY_ID.has(m.league_id) && m.status === 'notstarted' && Date.parse(m.event_date) > now.getTime(),
  )

  const rows: PricedMatch[] = []
  const failures: unknown[] = []
  await inBatches(upcoming, 5, async (m) => {
    try {
      const found = await api.price(m.id)
      const market = found && found.books >= MIN_BOOKMAKERS ? combineBookmakers([found.price]) : null
      if (!found || !market) return
      const match = { id: idOf(m), league: LEAGUE_BY_ID.get(m.league_id)!, kickoff: m.event_date, home: m.home_team, away: m.away_team }
      rows.push(priced(match, { ...market, books: found.books }))
    } catch (error) {
      failures.push(error)
      console.error('[daily-job]', error)
    }
  })
  // One failed match is not a reason to lose the others. All of them failing is a real problem.
  if (failures.length && failures.length === upcoming.length) throw failures[0]
  await savePrices(supabase, rows)

  const stillOn = new Set(upcoming.map(idOf))
  const known = await knownMatches(supabase, date, isBsdLeague)
  return { leaguesSkipped: 0, cancelled: new Set(known.filter((m) => !stillOn.has(m.id)).map((m) => m.id)) }
}
