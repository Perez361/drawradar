// Saving prices and results. All sources use this, so a match is treated the same way
// wherever it comes from.

import type { SupabaseClient } from '@supabase/supabase-js'
import { HOUR_MS, utcDate } from './dates'
import { allRows, must, type MatchRow, type PickRow } from './db'
import type { MarketPrice } from './draw-model'
import { isOddsPapiLeague } from './leagues'
import { isSameMatch } from './team-names'

/** Kick-off to final result, with some room for delays. */
export const MATCH_MS = 2.25 * HOUR_MS
/** A pick with no result after this long was postponed or cancelled. */
const GIVE_UP_MS = 30 * HOUR_MS
/** Ignore a match unless this many bookmakers price it. OddsPapi is the exception, with one at a time. */
export const MIN_BOOKMAKERS = 3

export interface Score {
  home: number
  away: number
}

export interface Settled {
  settled: number
  draws: number
}

export interface MarketUpdate {
  leaguesSkipped: number
  /** Matches we priced earlier that have left the fixture list. */
  cancelled: Set<string>
}

export type PricedMatch = Omit<MatchRow, 'bets' | 'status' | 'home_goals' | 'away_goals' | 'is_draw'>

export function priced(
  match: { id: string; league: string; kickoff: string; home: string; away: string },
  price: MarketPrice,
): PricedMatch {
  return {
    id: match.id,
    league: match.league,
    match_date: utcDate(new Date(match.kickoff)),
    kickoff: match.kickoff,
    home_team: match.home,
    away_team: match.away,
    home_odds: price.home,
    draw_odds: price.draw,
    away_odds: price.away,
    fair_home: price.fairHome,
    fair_draw: price.fairDraw,
    fair_away: price.fairAway,
    books: price.books,
  }
}

export async function savePrices(supabase: SupabaseClient, matches: PricedMatch[]): Promise<void> {
  if (!matches.length) return
  // A postponed match can come back later, so its status starts again from "scheduled".
  await must(supabase.from('draw_matches').upsert(matches.map((m) => ({ ...m, status: 'scheduled' }))).select('id'))
}

export type OurMatch = Pick<MatchRow, 'id' | 'league' | 'kickoff' | 'home_team' | 'away_team'>

/**
 * Saves the final scores of these leagues' picks, and of their other matches for the model to learn
 * from. Null means all leagues. A pick without a score is given up after a while, but only if the source
 * would have known it.
 */
export async function saveScores(
  supabase: SupabaseClient,
  leagues: string[] | null,
  scoreOf: (match: OurMatch) => Score | null,
  now: Date,
  wouldKnow: (match: OurMatch) => boolean = () => true,
): Promise<Settled> {
  const over = new Date(now.getTime() - MATCH_MS).toISOString()

  const openPicks = supabase.from('draw_picks').select('*').is('outcome', null).lte('kickoff', over)
  const picks: PickRow[] = await must(leagues ? openPicks.in('league', leagues) : openPicks)
  let settled = 0
  let draws = 0
  for (const pick of picks) {
    const match = { ...pick, id: pick.match_id }
    const score = scoreOf(match)
    const isGivenUp = now.getTime() - Date.parse(pick.kickoff) > GIVE_UP_MS && wouldKnow(match)
    if (!score && !isGivenUp) continue
    const isDraw = score !== null && score.home === score.away
    await must(
      supabase
        .from('draw_picks')
        .update({
          outcome: score ? (isDraw ? 'draw' : 'no_draw') : 'void',
          home_goals: score?.home ?? null,
          away_goals: score?.away ?? null,
        })
        .eq('pick_date', pick.pick_date)
        .eq('match_id', pick.match_id)
        .select('match_id'),
    )
    if (score) settled++
    if (isDraw) draws++
  }

  const matches = await allRows<MatchRow>((from, to) => {
    const open = supabase.from('draw_matches').select('*').eq('status', 'scheduled').lte('kickoff', over)
    return (leagues ? open.in('league', leagues) : open).order('id').range(from, to)
  })
  const finished = matches.flatMap((m) => {
    const score = scoreOf(m)
    if (!score) return []
    return [{ ...m, status: 'finished', home_goals: score.home, away_goals: score.away, is_draw: score.home === score.away }]
  })
  if (finished.length) await must(supabase.from('draw_matches').upsert(finished).select('id'))

  return { settled, draws }
}

/** Matches already priced for a day, in the given leagues. */
export async function knownMatches(
  supabase: SupabaseClient,
  date: string,
  isOurs: (league: string) => boolean,
): Promise<Array<{ id: string; league: string }>> {
  const rows: Array<{ id: string; league: string }> = await must(
    supabase.from('draw_matches').select('id, league').eq('match_date', date).eq('status', 'scheduled'),
  )
  return rows.filter((m) => isOurs(m.league))
}

export async function inBatches<T>(items: T[], size: number, work: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(work))
}

/** A source that was down can add a match later that OddsPapi already gave us. Then its own is kept. */
export function withoutDoubles<T extends Pick<MatchRow, 'league' | 'kickoff' | 'home_team' | 'away_team'>>(matches: T[]): T[] {
  const others = matches.filter((m) => !isOddsPapiLeague(m.league))
  return matches.filter((m) => !isOddsPapiLeague(m.league) || !others.some((other) => isSameMatch(other, m)))
}
