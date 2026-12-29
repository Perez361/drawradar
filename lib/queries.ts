// What the pages read from the database.

import { addDays, utcDate } from './dates'
import {
  allRows,
  db,
  must,
  type MatchRow,
  type MyMatchRow,
  type PickRow,
  type RunRow,
  type TicketGameRow,
  type TicketRecord,
  type TierRecord,
} from './db'
import type { DrawModel } from './draw-model'
import { STARTING_MODEL } from './leagues'
import { MIN_DRAW_CHANCE } from './picks'

export async function getDay(date: string): Promise<{ picks: PickRow[]; matchesChecked: number }> {
  const [picks, matches] = await Promise.all([
    must(db().from('draw_picks').select('*').eq('pick_date', date).order('rank')),
    db().from('draw_matches').select('id', { count: 'exact', head: true }).eq('match_date', date),
  ])
  return { picks: picks as PickRow[], matchesChecked: matches.count ?? 0 }
}

/** Every match we looked up for these days, with its odds. */
export async function getMatches(dates: string[]): Promise<MatchRow[]> {
  return allRows<MatchRow>((from, to) => db().from('draw_matches').select('*').in('match_date', dates).order('id').range(from, to))
}

/** The most recent day before `date` that has picks. */
export async function getLastPickDate(date: string): Promise<string | null> {
  const rows = await must(
    db().from('draw_picks').select('pick_date').lt('pick_date', date).order('pick_date', { ascending: false }).limit(1),
  )
  return rows[0]?.pick_date ?? null
}

export async function getTrackRecord(): Promise<TierRecord[]> {
  return must(db().from('draw_track_record').select('*').order('tier'))
}

/** How many of the correct score tips were right. */
export async function getTipRecord(): Promise<{ settled: number; right: number }> {
  const count = async (onlyRight: boolean) => {
    const query = db().from('draw_picks').select('match_id', { count: 'exact', head: true })
    const { count: found, error } = await (onlyRight ? query.is('tip_right', true) : query.not('tip_right', 'is', null))
    if (error) throw new Error(`Database error: ${error.message}`)
    return found ?? 0
  }
  const [settled, right] = await Promise.all([count(false), count(true)])
  return { settled, right }
}

/** How often any match we looked up ended in a draw. This is what the picks have to beat. */
export async function getAverageMatch(): Promise<{ finished: number; draws: number }> {
  const count = async (onlyDraws: boolean) => {
    let query = db().from('draw_matches').select('id', { count: 'exact', head: true }).eq('status', 'finished')
    if (onlyDraws) query = query.eq('is_draw', true)
    return (await query).count ?? 0
  }
  const [finished, draws] = await Promise.all([count(false), count(true)])
  return { finished, draws }
}

export async function getLastGoodRun(): Promise<RunRow | null> {
  const rows = await must(
    db().from('draw_runs').select('*').eq('status', 'ok').order('id', { ascending: false }).limit(1),
  )
  return rows[0] ?? null
}

export async function getModelInfo(): Promise<{ trained_on: number; created_at: string } | null> {
  const rows = await must(
    db().from('draw_models').select('trained_on, created_at').order('version', { ascending: false }).limit(1),
  )
  return rows[0] ?? null
}

export async function getCurrentModel(): Promise<DrawModel> {
  const rows = await must(db().from('draw_models').select('*').order('version', { ascending: false }).limit(1))
  return rows[0] ?? STARTING_MODEL
}

const HISTORY_DAYS = 14

export interface HistoryDay {
  date: string
  picks: PickRow[]
}

/** Two weeks of picks, newest first, ending the day before `before`. */
export async function getHistory(before = addDays(utcDate(), 1)): Promise<{ days: HistoryDay[]; older: string | null }> {
  const picks: PickRow[] = await must(
    db()
      .from('draw_picks')
      .select('*')
      .lt('pick_date', before)
      .gte('pick_date', addDays(before, -HISTORY_DAYS))
      .order('pick_date', { ascending: false })
      .order('rank'),
  )
  const days = new Map<string, PickRow[]>()
  for (const p of picks) days.set(p.pick_date, [...(days.get(p.pick_date) ?? []), p])

  const last = await getLastPickDate(addDays(before, -HISTORY_DAYS))
  return {
    days: [...days].map(([date, rows]) => ({ date, picks: rows })),
    older: last ? addDays(last, 1) : null,
  }
}

export async function getMatch(id: string): Promise<{ match: MatchRow; pick: PickRow | null } | null> {
  const [matches, picks] = await Promise.all([
    must(db().from('draw_matches').select('*').eq('id', id).limit(1)),
    must(db().from('draw_picks').select('*').eq('match_id', id).order('pick_date', { ascending: false }).limit(1)),
  ])
  return matches[0] ? { match: matches[0] as MatchRow, pick: (picks[0] as PickRow) ?? null } : null
}

export interface TicketDay {
  date: string
  tickets: Array<{ target: number; games: TicketGameRow[] }>
}

/** The tickets of tomorrow and the two weeks before it, newest day first. */
export async function getTicketDays(today = utcDate()): Promise<TicketDay[]> {
  const games: TicketGameRow[] = await must(
    db()
      .from('draw_ticket_games')
      .select('*')
      .gte('ticket_date', addDays(today, -HISTORY_DAYS))
      .order('ticket_date', { ascending: false })
      .order('target')
      .order('kickoff')
      .order('match_id'),
  )
  const days = new Map<string, Map<number, TicketGameRow[]>>()
  for (const g of games) {
    const day = days.get(g.ticket_date) ?? new Map<number, TicketGameRow[]>()
    day.set(g.target, [...(day.get(g.target) ?? []), g])
    days.set(g.ticket_date, day)
  }
  return [...days].map(([date, day]) => ({ date, tickets: [...day].map(([target, rows]) => ({ target, games: rows })) }))
}

export async function getTicketRecord(): Promise<TicketRecord[]> {
  return must(db().from('draw_ticket_record').select('*').order('target'))
}

/** The matches the owner saved on /check, newest day first. Supabase returns at most 1,000. */
export async function getMyMatches(): Promise<MyMatchRow[]> {
  return must(
    db().from('draw_my_matches').select('*').order('match_date', { ascending: false }).order('draw_chance', { ascending: false }),
  )
}

export interface HitRate {
  settled: number
  draws: number
}

/** How many saved matches ended in a draw: all of them, and only those rated above an average match. */
export async function getMyRecord(): Promise<{ all: HitRate; strong: HitRate }> {
  const count = async (minChance: number, isDraw?: boolean) => {
    const query = db().from('draw_my_matches').select('id', { count: 'exact', head: true }).gte('draw_chance', minChance)
    const { count: found, error } = await (isDraw ? query.is('is_draw', true) : query.not('is_draw', 'is', null))
    if (error) throw new Error(`Database error: ${error.message}`)
    return found ?? 0
  }
  const [settled, draws, strongSettled, strongDraws] = await Promise.all([
    count(0),
    count(0, true),
    count(MIN_DRAW_CHANCE),
    count(MIN_DRAW_CHANCE, true),
  ])
  return { all: { settled, draws }, strong: { settled: strongSettled, draws: strongDraws } }
}
