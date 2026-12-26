// The matches the owner typed in on /check and saved.
//
// They have their own table and their own record. The model does not learn from them, because
// one bookmaker's odds and a score typed by hand are less reliable than what the job collects.

import type { BsdApi } from './bsd-api'
import { addDays, utcDate } from './dates'
import { allRows, db, must, type MatchRow, type MyMatchRow } from './db'
import { chanceFromOdds } from './draw-model'
import { ODDSPAPI_KEYS } from './leagues'
import { getCurrentModel } from './queries'
import type { Score } from './save-matches'
import { findMatch, type Teams } from './team-names'
import type { TypedMatch } from './typed-matches'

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

/** A match from one of the sources. The score is null while it is not over. */
interface Played extends Teams {
  kickoff: string
  score: Score | null
}
/** Every match that a source knows around these days, the first day first. */
export type MatchesOn = (dates: string[]) => Promise<Played[]>

/** Fills in the scores that one source has for the saved matches, and returns how many. */
export async function fillInMyScores(matchesOn: MatchesOn, now: Date): Promise<number> {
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

  const matches = await matchesOn([...new Set(waiting.map((m) => m.match_date))])
  let filledIn = 0
  for (const m of waiting) {
    const score = findMatch(m, matches)?.score
    if (!score) continue
    await saveMyScore(m.id, score)
    filledIn++
  }
  return filledIn
}

const scoreFrom = (home: number | null, away: number | null) => (home === null || away === null ? null : { home, away })

export const bsdScores =
  (bsd: BsdApi): MatchesOn =>
  async (dates) =>
    // One day more on both sides, because a late match can fall on another day in UTC.
    (await bsd.matches(addDays(dates[0], -1), addDays(dates[dates.length - 1], 1))).map((m) => ({
      home_team: m.home_team,
      away_team: m.away_team,
      kickoff: m.event_date,
      score: m.status === 'finished' ? scoreFrom(m.home_score, m.away_score) : null,
    }))

/** Our own matches from OddsPapi. If one was a pick, we may have paid for its score. */
export const oddsPapiScores: MatchesOn = async (dates) => {
  const rows = await allRows<MatchRow>((from, to) =>
    db()
      .from('draw_matches')
      .select('*')
      .like('league', ODDSPAPI_KEYS)
      .gte('match_date', dates[0])
      .lte('match_date', dates[dates.length - 1])
      .order('id')
      .range(from, to),
  )
  return rows.map((m) => ({ ...m, score: scoreFrom(m.home_goals, m.away_goals) }))
}
