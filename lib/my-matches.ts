// The matches the owner typed in on /check and saved.
//
// They have their own table and their own record. The model does not learn from them, because
// one bookmaker's odds and a score typed by hand are less reliable than what the job collects.

import type { BsdApi } from './bsd-api'
import { addDays, utcDate } from './dates'
import { db, must, type MyMatchRow } from './db'
import { chanceFromOdds } from './draw-model'
import { getCurrentModel } from './queries'
import type { Score } from './save-matches'
import { findMatch, type TypedMatch } from './typed-matches'

/** Scores are looked for this long. After that they can still be typed in. */
const LOOK_BACK_DAYS = 7

export interface MatchToSave extends Pick<TypedMatch, 'name' | 'odds'> {
  date: string
}

/** Saves the matches that have a name and usable odds, and returns how many. */
export async function saveMyMatches(matches: MatchToSave[]): Promise<number> {
  const keyOf = (date: string, name: string) => `${date} ${name.toLowerCase()}`
  const model = await getCurrentModel()
  const dates = [...new Set(matches.map((m) => m.date))]
  const saved: MyMatchRow[] = await must(db().from('draw_my_matches').select('*').in('match_date', dates))
  const known = new Map(saved.map((m) => [keyOf(m.match_date, m.name), m]))

  // Saving a match again updates its odds, unless it already has a score.
  const rows = new Map<string, Omit<MyMatchRow, 'id' | 'home_goals' | 'away_goals' | 'is_draw'>>()
  for (const { name, odds, date } of matches) {
    const chance = odds && chanceFromOdds(model, odds)
    const before = known.get(keyOf(date, name))
    if (!name || !odds || chance === null || (before && before.is_draw !== null)) continue
    rows.set(keyOf(date, name), {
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

/**
 * Fills in the scores of saved matches from leagues that Bzzoiro has, and returns how many. That
 * includes every league of The Odds API. The owner types in the rest.
 */
export async function fillInMyScores(api: BsdApi, now: Date): Promise<number> {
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

  const matches = await api.matches(addDays(waiting[0].match_date, -1), today)
  let filledIn = 0
  for (const m of waiting) {
    const real = findMatch(m, matches)
    if (real?.status !== 'finished' || real.home_score === null || real.away_score === null) continue
    await saveMyScore(m.id, { home: real.home_score, away: real.away_score })
    filledIn++
  }
  return filledIn
}
