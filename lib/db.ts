// Database access. Server only: it uses the service role key, which must never reach a browser.
// The tables are created by supabase/setup.sql.

import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js'
import type { Bet, BetPrice } from './bets'

export interface MatchRow {
  id: string
  league: string
  match_date: string
  kickoff: string
  home_team: string
  away_team: string
  home_odds: number
  draw_odds: number
  away_odds: number
  fair_home: number
  fair_draw: number
  fair_away: number
  books: number
  /** The odds of other bets, for tickets. Only some matches have them. */
  bets: BetPrice[] | null
  status: 'scheduled' | 'finished' | 'no_result'
  home_goals: number | null
  away_goals: number | null
  is_draw: boolean | null
}

export interface PickRow {
  pick_date: string
  match_id: string
  rank: number
  league: string
  kickoff: string
  home_team: string
  away_team: string
  draw_odds: number
  draw_chance: number
  model_version: number
  outcome: 'draw' | 'no_draw' | 'void' | null
  home_goals: number | null
  away_goals: number | null
  /** The correct score we tip, only for the Best 3: 0 means 0-0, and 1 means 1-1. */
  tip_goals: 0 | 1 | null
  tip_chance: number | null
  /** The database fills this in with the result. */
  tip_right: boolean | null
}

export interface RunRow {
  id: number
  started_at: string
  finished_at: string | null
  trigger: 'schedule' | 'admin'
  status: 'running' | 'ok' | 'error'
  message: string
  credits_left: number | null
}

/** A match the owner typed in on /check and saved. */
export interface MyMatchRow {
  id: number
  match_date: string
  name: string
  home_odds: number | null
  draw_odds: number
  away_odds: number | null
  draw_chance: number
  home_goals: number | null
  away_goals: number | null
  is_draw: boolean | null
}

/** One game of a ticket. A ticket is all the games with the same date and target. */
export interface TicketGameRow {
  ticket_date: string
  match_id: string
  /** The total odds the ticket aims for. */
  target: number
  league: string
  kickoff: string
  home_team: string
  away_team: string
  bet: Bet
  odds: number
  chance: number
  outcome: 'won' | 'lost' | 'void' | null
  home_goals: number | null
  away_goals: number | null
}

export interface TicketRecord {
  target: number
  settled: number
  won: number
  expected: number
}

export interface TierRecord {
  tier: number
  settled: number
  draws: number
  expected: number
  days: number
  days_with_draw: number
}

let client: SupabaseClient | undefined

export function db(): SupabaseClient {
  if (client) return client
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must both be set.')
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    // Never let Next.js cache a database answer, or the page could show old picks.
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  })
  return client
}

/** Returns the data, or throws an error that says what to do. */
export async function must<T>(
  query: PromiseLike<{ data: T; error: PostgrestError | null }>,
): Promise<NonNullable<T>> {
  const { data, error } = await query
  if (error) {
    // The first two codes are for a missing table, and the others for a missing column.
    const isOutOfDate = ['PGRST205', '42P01', 'PGRST204', '42703'].includes(error.code)
    throw new Error(
      isOutOfDate
        ? 'The database tables are missing or out of date. Run supabase/setup.sql in the Supabase SQL Editor.'
        : `Database error: ${error.message}`,
    )
  }
  return data as NonNullable<T>
}

/** Supabase returns at most 1,000 rows at a time, so this asks for one part after the other. */
export async function allRows<T>(
  part: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: PostgrestError | null }>,
  limit = Infinity,
): Promise<T[]> {
  const rows: T[] = []
  while (rows.length < limit) {
    const next = await must(part(rows.length, rows.length + 999))
    if (!next.length) break
    rows.push(...next)
  }
  return rows
}
