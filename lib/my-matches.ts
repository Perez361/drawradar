// The matches the owner typed in on /check and saved.
//
// They have their own table and their own record. The model does not learn from them, because
// one bookmaker's odds and a score typed by hand are less reliable than what the job collects.

import type { BsdApi, BsdMatch } from './bsd-api'
import { addDays, utcDate } from './dates'
import { allRows, db, must, type MatchRow, type MyMatchRow } from './db'
import { chanceFromOdds } from './draw-model'
import { ODDSPAPI_KEYS } from './leagues'
import { getCurrentModel } from './queries'
import type { Score } from './save-matches'
import { findMatch, type TypedMatch } from './typed-matches'

/** Scores are looked for this long. After that they can still be typed in. */
const LOOK_BACK_DAYS = 7

/** Saves the matches that have a name and usable odds, and returns how many. */
export async function saveMyMatches(date: string, typed: Array<Pick<TypedMatch, 'name' | 'odds'>>): Promise<number> {
  const model = await getCurrentModel()
  const saved: MyMatchRow[] = await must(db().from('draw_my_matches').select('*').eq('match_date', date))
  const known = new Map(saved.map((m) => [m.name.toLowerCase(), m]))

  // Saving a match again updates its odds, unless it already has a score.
  const rows = new Map<string, Omit<MyMatchRow, 'id' | 'home_goals' | 'away_goals' | 'is_draw'>>()
  for (const { name, odds } of typed) {
    const chance = odds && chanceFromOdds(model, odds)
    const before = known.get(name.toLowerCase())
    if (!name || !odds || chance === null || (before && before.is_draw !== null)) continue
    rows.set(name.toLowerCase(), {
      match_date: date,
      name: before?.name ?? name,
      home_odds: odds.home,
      draw_odds: odds.draw,
      away_odds: odds.away,
      draw_chance: chance,
    })
  }
  if (rows.size) {
    await must(db().from('draw_my_matches').upsert([...rows.values()], { onConflict: 'match_date,name' }).select('id'))
  }
  return rows.size
}

/** Null takes the score away again. */
export async function saveMyScore(id: number, score: Score | null): Promise<void> {
  await must(
    db()
      .from('draw_my_matches')
      .update({ home_goals: score?.home ?? null, away_goals: score?.away ?? null })
      .eq('id', id)
      .select('id'),
  )
}

export async function removeMyMatch(id: number): Promise<void> {
  await must(db().from('draw_my_matches').delete().eq('id', id).select('id'))
}

type RealMatch = Pick<BsdMatch, 'home_team' | 'away_team' | 'event_date' | 'status' | 'home_score' | 'away_score'>

/**
 * Fills in the scores of saved matches, and returns how many. Bzzoiro knows its own leagues and those
 * of The Odds API. From OddsPapi's leagues we only have the results of our own picks, because each one
 * costs a request. The owner types in the rest.
 */
export async function fillInMyScores(bsd: BsdApi | null, now: Date): Promise<number> {
  const today = utcDate(now)
  const waiting: MyMatchRow[] = await must(
    db()
      .from('draw_my_matches')
      .select('*')
      .is('is_draw', null)
      .gte('match_date', addDays(today, -LOOK_BACK_DAYS))
      .lte('match_date', today)
      .order('match_date'),
  )
  if (!waiting.length) return 0

  const fromBsd: RealMatch[] = bsd ? await bsd.matches(addDays(waiting[0].match_date, -1), today) : []
  const fromOddsPapi = new Map<string, RealMatch[]>()
  let filledIn = 0
  for (const m of waiting) {
    const day = m.match_date
    if (!fromOddsPapi.has(day)) fromOddsPapi.set(day, await oddsPapiMatchesAround(day))
    const real = findMatch(m, fromBsd) ?? findMatch(m, fromOddsPapi.get(day)!)
    if (real?.status !== 'finished' || real.home_score === null || real.away_score === null) continue
    await saveMyScore(m.id, { home: real.home_score, away: real.away_score })
    filledIn++
  }
  return filledIn
}

async function oddsPapiMatchesAround(date: string): Promise<RealMatch[]> {
  const rows = await allRows<MatchRow>((from, to) =>
    db()
      .from('draw_matches')
      .select('*')
      .like('league', ODDSPAPI_KEYS)
      .gte('match_date', addDays(date, -1))
      .lte('match_date', addDays(date, 1))
      .order('id')
      .range(from, to),
  )
  return rows.map((m) => ({ ...m, event_date: m.kickoff, home_score: m.home_goals, away_score: m.away_goals }))
}
