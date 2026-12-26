// The scores of nearly every league in the world, from two free sources: KickoffAPI, and GOAL API for
// the matches that KickoffAPI does not have. Neither of them is used for prices.

import type { SupabaseClient } from '@supabase/supabase-js'
import { DAY_MS, utcDate } from './dates'
import { allRows, must, type MatchRow, type PickRow } from './db'
import { leagueOf } from './leagues'
import { MATCH_MS, saveScores, type OurMatch, type Score, type Settled } from './save-matches'
import { findSameMatch, type RealMatch } from './team-names'

export interface WorldMatch extends RealMatch {
  /** The score after 90 minutes, which is when a draw counts. Null if the match is not over. */
  score: Score | null
}

export interface WorldScores {
  /** Every match in the world on these days. */
  matches(dates: Iterable<string>): Promise<WorldMatch[]>
}

/**
 * Saves the results of all leagues. The matches have other ids and other names there, so they are found
 * by their kick-off, country and teams. `notOverYet` gets the ones that are known but have no final score.
 */
export async function saveWorldScores(
  supabase: SupabaseClient,
  api: WorldScores,
  now: Date,
  notOverYet: Set<string>,
): Promise<Settled> {
  const from = new Date(now.getTime() - 4 * DAY_MS).toISOString()
  const to = new Date(now.getTime() - MATCH_MS).toISOString()
  const matches = await allRows<MatchRow>((a, b) =>
    supabase
      .from('draw_matches')
      .select('*')
      .eq('status', 'scheduled')
      .gte('kickoff', from)
      .lte('kickoff', to)
      .order('id')
      .range(a, b),
  )
  const picks: PickRow[] = await must(
    supabase.from('draw_picks').select('*').is('outcome', null).gte('kickoff', from).lte('kickoff', to),
  )
  const open = new Map<string, OurMatch>([
    ...matches.map((m) => [m.id, m] as const),
    ...picks.map((p) => [p.match_id, { ...p, id: p.match_id }] as const),
  ])
  if (!open.size) return { settled: 0, draws: 0 }

  const theirs = await api.matches([...open.values()].map((m) => utcDate(new Date(m.kickoff))))
  const scores = new Map<string, Score>()
  for (const [id, match] of open) {
    const found = findSameMatch({ ...match, country: leagueOf(match.league).country }, theirs)
    if (found?.score) scores.set(id, found.score)
    else if (found) notOverYet.add(id)
  }
  // They do not know every match, so a missing one is never given up here.
  return saveScores(supabase, null, (m) => scores.get(m.id) ?? null, now, () => false)
}
