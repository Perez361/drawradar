// Saves the day's tickets, and later their results. The games come from the matches that the daily job has
// already looked up, and so do the scores, so tickets cost no requests.

import type { SupabaseClient } from '@supabase/supabase-js'
import { betInfo } from './bets'
import { DAY_MS } from './dates'
import { allRows, must, type MatchRow, type TicketGameRow } from './db'
import { MATCH_MS, withoutDoubles } from './save-matches'
import { buildTickets, TARGETS } from './tickets'

/** Without a score after this long, a game was not played, or no source knows it. */
const GIVE_UP_MS = 5 * DAY_MS

/** Gives every finished game its result. */
export async function settleTickets(supabase: SupabaseClient, now: Date): Promise<void> {
  const open: TicketGameRow[] = await must(
    supabase
      .from('draw_ticket_games')
      .select('*')
      .is('outcome', null)
      .lte('kickoff', new Date(now.getTime() - MATCH_MS).toISOString())
      .order('kickoff')
      .limit(100),
  )
  if (!open.length) return
  const matches: MatchRow[] = await must(
    supabase.from('draw_matches').select('*').eq('status', 'finished').in('id', open.map((g) => g.match_id)),
  )
  const byId = new Map(matches.map((m) => [m.id, m]))
  for (const game of open) {
    const match = byId.get(game.match_id)
    if (!match && now.getTime() - Date.parse(game.kickoff) < GIVE_UP_MS) continue
    await must(
      supabase
        .from('draw_ticket_games')
        .update({
          outcome: !match ? 'void' : betInfo(game.bet).hasWon(match.home_goals!, match.away_goals!) ? 'won' : 'lost',
          home_goals: match?.home_goals ?? null,
          away_goals: match?.away_goals ?? null,
        })
        .eq('ticket_date', game.ticket_date)
        .eq('match_id', game.match_id)
        .select('match_id'),
    )
  }
}

/**
 * Builds the tickets of a day again from the newest odds. Once the first game of a ticket has started, that
 * ticket stays as it is. Returns how many tickets there are.
 */
export async function saveTickets(
  supabase: SupabaseClient,
  date: string,
  now: Date,
  cancelled: Set<string>,
  onSportyBet = new Set<string>(),
): Promise<number> {
  const matches = await allRows<MatchRow>((from, to) =>
    supabase.from('draw_matches').select('*').eq('match_date', date).order('id').range(from, to),
  )
  const current: TicketGameRow[] = await must(supabase.from('draw_ticket_games').select('*').eq('ticket_date', date))
  const hasStarted = (m: { kickoff: string }) => Date.parse(m.kickoff) <= now.getTime()
  const locked = new Set(current.filter(hasStarted).map((g) => g.target))
  const kept = current.filter((g) => locked.has(g.target))
  const taken = new Set(kept.map((g) => g.match_id))

  const tickets = buildTickets(
    withoutDoubles(matches)
      .filter((m) => m.status === 'scheduled' && !hasStarted(m) && !cancelled.has(m.id) && !taken.has(m.id))
      .map((m) => ({
        id: m.id,
        kickoff: m.kickoff,
        onSportyBet: onSportyBet.has(m.id),
        bets: [
          { bet: 'home', odds: m.home_odds, fair: m.fair_home },
          { bet: 'away', odds: m.away_odds, fair: m.fair_away },
          ...(m.bets ?? []),
        ],
      })),
    TARGETS.filter((target) => !locked.has(target)),
  )

  // Save first and remove second, so a failure in between can never lose the day's tickets.
  const byId = new Map(matches.map((m) => [m.id, m]))
  const rows = tickets.flatMap(({ target, games }) =>
    games.map((g) => {
      const { league, kickoff, home_team, away_team } = byId.get(g.id)!
      return { ticket_date: date, match_id: g.id, target, league, kickoff, home_team, away_team, bet: g.bet, odds: g.odds, chance: g.chance }
    }),
  )
  if (rows.length) await must(supabase.from('draw_ticket_games').upsert(rows).select('match_id'))
  const saved = new Set([...taken, ...rows.map((r) => r.match_id)])
  const dropped = current.map((g) => g.match_id).filter((id) => !saved.has(id))
  if (dropped.length) {
    await must(supabase.from('draw_ticket_games').delete().eq('ticket_date', date).in('match_id', dropped).select('match_id'))
  }
  return locked.size + tickets.length
}
