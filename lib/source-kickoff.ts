// KickoffAPI's part of the daily job: the scores of all matches that no other free source knows.

import type { SupabaseClient } from '@supabase/supabase-js'
import { DAY_MS, utcDate } from './dates'
import { allRows, must, type MatchRow, type PickRow } from './db'
import type { KickoffApi } from './kickoff-api'
import { leagueOf } from './leagues'
import { MATCH_MS, saveScores, type OurMatch, type Score, type Settled } from './save-matches'
import { findSameMatch } from './team-names'

/**
 * Saves the results of all leagues. Its matches have other ids and other names, so they are found by
 * their kick-off, country and teams. `notOverYet` are the ones it knows but has no final score for.
 */
export async function saveKickoffResults(
  supabase: SupabaseClient,
  api: KickoffApi,
  now: Date,
): Promise<Settled & { notOverYet: Set<string> }> {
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
  const notOverYet = new Set<string>()
  if (!open.size) return { settled: 0, draws: 0, notOverYet }

  const theirs = await api.matches([...open.values()].map((m) => utcDate(new Date(m.kickoff))))
  const scores = new Map<string, Score>()
  for (const [id, match] of open) {
    const found = findSameMatch({ ...match, country: leagueOf(match.league).country }, theirs)
    if (found?.score) scores.set(id, found.score)
    else if (found) notOverYet.add(id)
  }
  // It does not know every match, so a missing one is never given up here.
  const saved = await saveScores(supabase, null, (m) => scores.get(m.id) ?? null, now, () => false)
  return { ...saved, notOverYet }
}
