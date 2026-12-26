// The daily job. Vercel runs it twice a day (see vercel.json) and the admin page can run it
// by hand.
//
//   1. Save the results of earlier picks.
//   2. Learn from every finished match.
//   3. Look up bookmaker prices for the next match day.
//   4. Save the matches most likely to end in a draw.
//
// Every step can safely be repeated, so if one run fails, the next one catches up.

import type { SupabaseClient } from '@supabase/supabase-js'
import { addDays, DAY_MS, daysLeftInMonth, HOUR_MS, startOf, utcDate } from './dates'
import { db, must, type MatchRow, type PickRow } from './db'
import { combineBookmakers, learn, predictDraw, type DrawModel } from './draw-model'
import { LEAGUES, STARTING_MODEL } from './leagues'
import { finalScore, OddsApi, OddsApiBlocked, ODDS_COST, pricesOf, RESULTS_COST, type FixtureResult } from './odds-api'
import { choosePicks } from './picks'

/** From this hour (UTC) the job prepares tomorrow's picks. Before it, today's. */
const EVENING_HOUR = 20
/** Kick-off to final result, with some room for delays. */
const MATCH_MS = 2.25 * HOUR_MS
/** A pick with no result after this long was postponed or cancelled. */
const GIVE_UP_MS = 30 * HOUR_MS
/** One odds request covers a league's matches for this many days. */
const PRICE_DAYS = 3
/** Ignore a match unless at least this many bookmakers price it. */
const MIN_BOOKMAKERS = 3
/** Learn again after this many new results. */
const LEARN_EVERY = 25
const LEARN_FROM_NEWEST = 20_000
/** Spend at most this many times the daily average, so a busy Saturday fits. */
const BUSY_DAY_FACTOR = 1.5
const FREE_PLAN_CREDITS = 500

export interface RunResult {
  ok: boolean
  /** Another run is still going, so nothing was done. */
  busy?: boolean
  message: string
  date?: string
  picks?: number
  creditsLeft?: number | null
}

export async function runDailyJob(trigger: 'schedule' | 'admin', now = new Date()): Promise<RunResult> {
  const supabase = db()
  const key = process.env.ODDS_API_KEY
  if (!key) throw new Error('ODDS_API_KEY is not set.')

  const [last] = await must(
    supabase.from('draw_runs').select('status, started_at').order('id', { ascending: false }).limit(1),
  )
  // After 5 minutes Vercel has stopped a run for certain, so it no longer blocks a new one.
  if (last?.status === 'running' && Date.now() - Date.parse(last.started_at) < 5 * 60_000) {
    return { ok: false, busy: true, message: 'An update is already running. Try again in a few minutes.' }
  }
  const run = await must(supabase.from('draw_runs').insert({ trigger }).select('id').single())

  const api = new OddsApi(key)
  const finish = async (result: RunResult): Promise<RunResult> => {
    await supabase
      .from('draw_runs')
      .update({
        status: result.ok ? 'ok' : 'error',
        message: result.message,
        credits_left: api.creditsLeft,
        finished_at: new Date().toISOString(),
      })
      .eq('id', run.id)
    return { ...result, creditsLeft: api.creditsLeft }
  }

  try {
    const date = now.getUTCHours() >= EVENING_HOUR ? addDays(utcDate(now), 1) : utcDate(now)
    const notes: string[] = []

    // This request is free, and its reply also says how many credits are left.
    const leagues = (await api.activeLeagues()).filter((league) => league in LEAGUES)
    const budget = runBudget(api.creditsLeft, now)
    const canSpend = (credits: number) =>
      api.creditsSpent + credits <= budget && (api.creditsLeft === null || api.creditsLeft >= credits)

    const results = await saveResults(supabase, api, canSpend, now)
    if (results.settled) notes.push(`Results saved: ${results.draws} of ${count(results.settled, 'pick')} ended in a draw.`)

    const { model, version, trainedOn, isNew } = await learnFromResults(supabase)
    if (isNew) notes.push(`Learned from ${count(trainedOn, 'finished match', 'finished matches')}.`)

    const market = await lookUpPrices(supabase, api, leagues, date, now, canSpend)
    if (market.leaguesSkipped) {
      notes.push(
        api.creditsLeft === 0
          ? 'No Odds API credits are left this month. They reset on the 1st.'
          : `Skipped ${count(market.leaguesSkipped, 'league')} to save credits.`,
      )
    }

    const picks = await savePicks(supabase, date, model, version, now, market.cancelled)
    notes.push(`${count(picks.total, 'pick')} for ${date}, chosen from ${count(picks.checked, 'match', 'matches')}.`)

    return await finish({ ok: true, message: notes.join(' '), date, picks: picks.total })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error('[daily-job]', message)
    return finish({ ok: false, message })
  }
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** How many credits this run may use, so the monthly allowance lasts until the 1st. */
export function runBudget(creditsLeft: number | null, now: Date): number {
  const perDay = creditsLeft === null ? FREE_PLAN_CREDITS / 30 : creditsLeft / daysLeftInMonth(now)
  return Math.max(RESULTS_COST, Math.ceil(perDay * BUSY_DAY_FACTOR))
}

// ─── 1. Results ───────────────────────────────────────────────────────────────

async function saveResults(
  supabase: SupabaseClient,
  api: OddsApi,
  canSpend: (credits: number) => boolean,
  now: Date,
): Promise<{ settled: number; draws: number }> {
  const waiting: PickRow[] = await must(
    supabase.from('draw_picks').select('*').is('outcome', null).lte('kickoff', now.toISOString()),
  )
  const age = (m: { kickoff: string }) => now.getTime() - Date.parse(m.kickoff)
  let settled = 0
  let draws = 0

  for (const league of new Set(waiting.map((p) => p.league))) {
    const picks = waiting.filter((p) => p.league === league)
    // Wait until all of the league's picks are over, so its results are only paid for once.
    if (picks.some((p) => age(p) < MATCH_MS) || !canSpend(RESULTS_COST)) continue

    let results: Map<string, FixtureResult>
    try {
      results = new Map((await api.results(league)).map((r) => [r.id, r]))
    } catch (error) {
      if (error instanceof OddsApiBlocked) throw error
      console.error('[daily-job]', error)
      continue
    }
    const scoreOf = (id: string) => {
      const result = results.get(id)
      return result ? finalScore(result) : null
    }

    for (const pick of picks) {
      const score = scoreOf(pick.match_id)
      if (!score && age(pick) < GIVE_UP_MS) continue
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

    // The same request has the league's other results too, so the model can learn from them.
    const others: MatchRow[] = await must(
      supabase
        .from('draw_matches')
        .select('*')
        .eq('league', league)
        .eq('status', 'scheduled')
        .lte('kickoff', new Date(now.getTime() - MATCH_MS).toISOString()),
    )
    const finished = others.flatMap((m) => {
      const score = scoreOf(m.id)
      if (!score) return []
      return [{ ...m, status: 'finished', home_goals: score.home, away_goals: score.away, is_draw: score.home === score.away }]
    })
    if (finished.length) await must(supabase.from('draw_matches').upsert(finished).select('id'))
  }

  // Results are only available for 3 days. After that the match cannot be used for learning.
  await must(
    supabase
      .from('draw_matches')
      .update({ status: 'no_result' })
      .eq('status', 'scheduled')
      .lt('kickoff', new Date(now.getTime() - 4 * DAY_MS).toISOString())
      .select('id'),
  )
  return { settled, draws }
}

// ─── 2. Learning ──────────────────────────────────────────────────────────────

async function learnFromResults(
  supabase: SupabaseClient,
): Promise<{ model: DrawModel; version: number; trainedOn: number; isNew: boolean }> {
  const [saved] = await must(
    supabase.from('draw_models').select('*').order('version', { ascending: false }).limit(1),
  )
  const current = saved
    ? { model: saved as DrawModel, version: saved.version as number, trainedOn: saved.trained_on as number }
    : { model: STARTING_MODEL, version: 0, trainedOn: 0 }

  const { count: total, error } = await supabase
    .from('draw_matches')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'finished')
  if (error) throw new Error(`Database error: ${error.message}`)
  const finished = total ?? 0
  if (finished - current.trainedOn < LEARN_EVERY) return { ...current, isNew: false }

  const rows: Array<Pick<MatchRow, 'league' | 'fair_draw' | 'is_draw'>> = []
  while (rows.length < LEARN_FROM_NEWEST) {
    // Supabase returns at most 1,000 rows at a time.
    const page = await must(
      supabase
        .from('draw_matches')
        .select('league, fair_draw, is_draw')
        .eq('status', 'finished')
        .order('kickoff', { ascending: false })
        .order('id')
        .range(rows.length, rows.length + 999),
    )
    if (!page.length) break
    rows.push(...page)
  }

  const model = learn(
    STARTING_MODEL,
    rows.map((r) => ({ league: r.league, fairDraw: r.fair_draw, isDraw: r.is_draw === true })),
  )
  const { version } = await must(
    supabase.from('draw_models').insert({ ...model, trained_on: finished }).select('version').single(),
  )
  return { model, version, trainedOn: finished, isNew: true }
}

// ─── 3. Bookmaker prices ──────────────────────────────────────────────────────

async function lookUpPrices(
  supabase: SupabaseClient,
  api: OddsApi,
  leagues: string[],
  date: string,
  now: Date,
  canSpend: (credits: number) => boolean,
): Promise<{ leaguesSkipped: number; cancelled: Set<string> }> {
  const from = new Date(Math.max(now.getTime(), startOf(date).getTime()))
  const endOfDay = startOf(addDays(date, 1))

  // Free: which leagues play that day?
  const fixtures = new Map<string, string>()
  const checked = new Set<string>()
  await inBatches(leagues, 5, async (league) => {
    try {
      for (const f of await api.fixtures(league, from, endOfDay)) {
        const kickoff = Date.parse(f.commence_time)
        if (kickoff > now.getTime() && kickoff < endOfDay.getTime()) fixtures.set(f.id, league)
      }
      checked.add(league)
    } catch (error) {
      if (error instanceof OddsApiBlocked) throw error
      console.error('[daily-job]', error)
    }
  })

  const known: Array<Pick<MatchRow, 'id' | 'league'>> = await must(
    supabase.from('draw_matches').select('id, league').eq('match_date', date).eq('status', 'scheduled'),
  )
  const knownIds = new Set(known.map((m) => m.id))
  const missing = [...new Set([...fixtures].filter(([id]) => !knownIds.has(id)).map(([, league]) => league))].sort(
    (a, b) => LEAGUES[b].usualDraw - LEAGUES[a].usualDraw,
  )

  // Paid: prices for the leagues we do not have yet, the most draw-friendly ones first.
  const affordable = missing.filter((_, i) => canSpend((i + 1) * ODDS_COST))
  await inBatches(affordable, 5, async (league) => {
    try {
      const matches = await api.odds(league, from, startOf(addDays(date, PRICE_DAYS)))
      const rows = matches.flatMap((m) => {
        const price = combineBookmakers(pricesOf(m), MIN_BOOKMAKERS)
        if (!price || Date.parse(m.commence_time) <= now.getTime()) return []
        return [{
          id: m.id,
          league,
          match_date: utcDate(new Date(m.commence_time)),
          kickoff: m.commence_time,
          home_team: m.home_team,
          away_team: m.away_team,
          home_odds: price.home,
          draw_odds: price.draw,
          away_odds: price.away,
          fair_home: price.fairHome,
          fair_draw: price.fairDraw,
          fair_away: price.fairAway,
          books: price.books,
          status: 'scheduled',
        }]
      })
      if (rows.length) await must(supabase.from('draw_matches').upsert(rows).select('id'))
    } catch (error) {
      if (error instanceof OddsApiBlocked) throw error
      console.error('[daily-job]', error)
    }
  })

  // A match we priced earlier that has left the fixture list was postponed or cancelled.
  const cancelled = new Set(known.filter((m) => checked.has(m.league) && !fixtures.has(m.id)).map((m) => m.id))
  return { leaguesSkipped: missing.length - affordable.length, cancelled }
}

async function inBatches<T>(items: T[], size: number, work: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += size) await Promise.all(items.slice(i, i + size).map(work))
}

// ─── 4. Picks ─────────────────────────────────────────────────────────────────

async function savePicks(
  supabase: SupabaseClient,
  date: string,
  model: DrawModel,
  version: number,
  now: Date,
  cancelled: Set<string>,
): Promise<{ total: number; checked: number }> {
  const matches: MatchRow[] = await must(supabase.from('draw_matches').select('*').eq('match_date', date))
  const current: PickRow[] = await must(supabase.from('draw_picks').select('*').eq('pick_date', date))
  const byId = new Map(matches.map((m) => [m.id, m]))
  const chance = (m: MatchRow) => predictDraw(model, m.fair_draw, m.league)

  const { picks, dropped } = choosePicks(
    matches
      .filter((m) => m.status === 'scheduled' && !cancelled.has(m.id))
      .map((m) => ({ id: m.id, kickoff: m.kickoff, drawChance: chance(m) })),
    current.map((p) => ({ id: p.match_id, kickoff: p.kickoff, rank: p.rank })),
    now,
  )

  // Save first and remove second, so a failure in between can never lose the day's picks.
  if (picks.length) {
    const rows = picks.map(({ id, rank }) => {
      const m = byId.get(id)!
      return {
        pick_date: date,
        match_id: id,
        rank,
        league: m.league,
        kickoff: m.kickoff,
        home_team: m.home_team,
        away_team: m.away_team,
        draw_odds: m.draw_odds,
        draw_chance: chance(m),
        model_version: version,
      }
    })
    await must(supabase.from('draw_picks').upsert(rows).select('match_id'))
  }
  if (dropped.length) {
    await must(supabase.from('draw_picks').delete().eq('pick_date', date).in('match_id', dropped).select('match_id'))
  }
  const total = new Set([...current.map((p) => p.match_id).filter((id) => !dropped.includes(id)), ...picks.map((p) => p.id)]).size
  return { total, checked: matches.length }
}
