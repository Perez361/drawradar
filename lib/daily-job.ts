// The daily job. Vercel runs it twice a day (see vercel.json) and the admin page can run it
// by hand.
//
//   1. Save the results of earlier picks, and of matches the owner saved on /check.
//   2. Learn from every finished match.
//   3. Look up bookmaker prices for the next match day.
//   4. Save the matches most likely to end in a draw, and a correct score for the best 3.
//   5. Save the tickets with total odds of about 2, 3, 4 and 5.
//
// Every step can safely be repeated, so if one run fails, the next one catches up. Matches come
// from three separate sources and scores from two more, and if one of them fails the others still work.

import type { SupabaseClient } from '@supabase/supabase-js'
import { BsdApi } from './bsd-api'
import { addDays, DAY_MS, daysLeftInMonth, utcDate } from './dates'
import { allRows, db, must, type MatchRow, type PickRow } from './db'
import { learn, predictDraw, type DrawModel } from './draw-model'
import { GoalApi } from './goal-api'
import { isCompleteKey } from './keys'
import { KickoffApi } from './kickoff-api'
import { isOddsPapiLeague, pastResults, STARTING_MODEL, usualGoals } from './leagues'
import { lookUpMorePrices } from './more-prices'
import { bsdScores, fillInMyScores, oddsPapiScores, type MatchesOn } from './my-matches'
import { OddsApi, RESULTS_COST } from './odds-api'
import { OddsPapi } from './oddspapi'
import { choosePicks } from './picks'
import { withoutDoubles, type MarketUpdate, type Settled } from './save-matches'
import { saveTickets, settleTickets } from './save-tickets'
import { goalsPerMatch, TIPPED_PICKS, tipScore, type ScoreTip } from './score-tip'
import { lookUpBsdPrices, saveBsdResults } from './source-bsd'
import { isOddsApiLeague, lookUpOddsApiPrices, saveOddsApiResults } from './source-odds-api'
import { affordablePicks, findOnSportyBet, lookUpOddsPapiPrices, saveOddsPapiResults } from './source-oddspapi'
import { saveWorldScores } from './world-scores'

/** From this hour (UTC) the job prepares tomorrow's picks. Before it, today's. */
const EVENING_HOUR = 20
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
  const oddsApi = process.env.ODDS_API_KEY ? new OddsApi(process.env.ODDS_API_KEY) : null
  const bsd = process.env.BSD_API_TOKEN ? new BsdApi(process.env.BSD_API_TOKEN) : null
  const oddsPapi = process.env.ODDSPAPI_KEY ? new OddsPapi(process.env.ODDSPAPI_KEY) : null
  const kickoff = process.env.KICKOFF_API_KEY ? new KickoffApi(process.env.KICKOFF_API_KEY) : null
  const goal = process.env.GOAL_API_KEY ? new GoalApi(process.env.GOAL_API_KEY) : null
  if (!oddsApi && !bsd) throw new Error('ODDS_API_KEY is not set.')

  const [last] = await must(
    supabase.from('draw_runs').select('status, started_at').order('id', { ascending: false }).limit(1),
  )
  // After 5 minutes Vercel has stopped a run for certain, so it no longer blocks a new one.
  if (last?.status === 'running' && Date.now() - Date.parse(last.started_at) < 5 * 60_000) {
    return { ok: false, busy: true, message: 'An update is already running. Try again in a few minutes.' }
  }
  const run = await must(supabase.from('draw_runs').insert({ trigger }).select('id').single())

  const finish = async (result: RunResult): Promise<RunResult> => {
    const creditsLeft = oddsApi?.creditsLeft ?? null
    await supabase
      .from('draw_runs')
      .update({
        status: result.ok ? 'ok' : 'error',
        message: result.message,
        credits_left: creditsLeft,
        finished_at: new Date().toISOString(),
      })
      .eq('id', run.id)
    return { ...result, creditsLeft }
  }

  try {
    const date = now.getUTCHours() >= EVENING_HOUR ? addDays(utcDate(now), 1) : utcDate(now)
    const notes: string[] = []

    const problems = new Map<object, string>()
    if (!oddsApi) problems.set({}, 'ODDS_API_KEY is not set.')
    for (const [source, name] of [
      [oddsApi, 'ODDS_API_KEY'],
      [bsd, 'BSD_API_TOKEN'],
      [oddsPapi, 'ODDSPAPI_KEY'],
      [kickoff, 'KICKOFF_API_KEY'],
      [goal, 'GOAL_API_KEY'],
    ] as const) {
      if (source && !isCompleteKey(process.env[name]!)) {
        problems.set(source, `${name} in Vercel is not the complete key. Copy the full key again.`)
      }
    }
    /** Runs one step of one source. If the source fails, it is reported and left out of this run. */
    const attempt = async <T>(source: object, fallback: T, step: () => Promise<T>): Promise<T> => {
      if (problems.has(source)) return fallback
      try {
        return await step()
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        console.error('[daily-job]', message)
        problems.set(source, message)
        return fallback
      }
    }

    // These two requests are free. The first reply also says how many credits are left.
    const leagues = oddsApi ? await attempt(oddsApi, [], () => oddsApi.activeLeagues()) : []
    if (oddsPapi) await attempt(oddsPapi, undefined, () => oddsPapi.readLimit())
    const budget = runBudget(oddsApi?.creditsLeft ?? null, now)
    const canSpend = (credits: number) =>
      oddsApi !== null &&
      oddsApi.creditsSpent + credits <= budget &&
      (oddsApi.creditsLeft === null || oddsApi.creditsLeft >= credits)

    const nothing: Settled = { settled: 0, draws: 0 }
    const results: Settled[] = []
    const saveResults = async (source: object, step: () => Promise<Settled>) => {
      results.push(await attempt(source, nothing, step))
    }
    // The free sources go first. The other two only pay for picks that still have no result.
    const world = [kickoff, goal].filter((api) => api !== null)
    const notOverYet = new Set<string>()
    if (bsd) await saveResults(bsd, () => saveBsdResults(supabase, bsd, now))
    for (const api of world) await saveResults(api, () => saveWorldScores(supabase, api, now, notOverYet))
    if (oddsApi) await saveResults(oddsApi, () => saveOddsApiResults(supabase, oddsApi, canSpend, now))
    if (oddsPapi) await saveResults(oddsPapi, () => saveOddsPapiResults(supabase, oddsPapi, date, now, notOverYet))
    const settled = results.reduce((total, r) => total + r.settled, 0)
    const draws = results.reduce((total, r) => total + r.draws, 0)
    if (settled) notes.push(`Results saved: ${draws} of ${count(settled, 'pick')} ended in a draw.`)
    await forgetOldMatches(supabase, now)

    let filledIn = 0
    const fillIn = async (source: object, matchesOn: MatchesOn) => {
      // This counts as a step of its own, so if it fails the source can still help with the picks.
      if (!problems.has(source)) filledIn += await attempt({}, 0, () => fillInMyScores(matchesOn, now))
    }
    if (bsd) await fillIn(bsd, bsdScores(bsd))
    for (const api of world) await fillIn(api, (dates) => api.matches(dates))
    await fillIn({}, oddsPapiScores)
    if (filledIn) notes.push(`Filled in the score of ${count(filledIn, 'saved match', 'saved matches')}.`)

    const { model, version, trainedOn, isNew } = await learnFromResults(supabase)
    if (isNew) notes.push(`Learned from ${count(trainedOn, 'finished match', 'finished matches')}.`)

    const unchanged: MarketUpdate = { leaguesSkipped: 0, cancelled: new Set() }
    const markets = [
      oddsApi
        ? await attempt(oddsApi, unchanged, () =>
            lookUpOddsApiPrices(supabase, oddsApi, leagues.filter(isOddsApiLeague), date, now, canSpend),
          )
        : unchanged,
      bsd ? await attempt(bsd, unchanged, () => lookUpBsdPrices(supabase, bsd, date, now)) : unchanged,
    ]
    const skipped = markets[0].leaguesSkipped
    if (skipped) {
      notes.push(
        oddsApi?.creditsLeft === 0
          ? 'No Odds API credits are left this month. They reset on the 1st.'
          : `Skipped ${count(skipped, 'league')} to save credits.`,
      )
    }
    if (oddsPapi) {
      const extra = await attempt(oddsPapi, null, () => lookUpOddsPapiPrices(supabase, oddsPapi, date, now))
      const skippedToo = extra?.skipped ? ` and skipped ${extra.skipped}` : ''
      if (extra) notes.push(`Added ${count(extra.added, 'league')} from OddsPapi${skippedToo}.`)
      if (oddsPapi.requestsLeft === 0) notes.push('No OddsPapi requests are left this month. They reset on the 1st.')
      else if (oddsPapi.requestsSpent) notes.push(`${oddsPapi.requestsLeft} OddsPapi requests are left this month.`)
    }

    if (kickoff) {
      // This counts as a step of its own, because the scores have been saved by now.
      const compared = problems.has(kickoff)
        ? 0
        : await attempt({}, 0, () => lookUpMorePrices(supabase, kickoff, date, model, now, trigger === 'admin'))
      if (compared) notes.push(`Looked up more odds for ${count(compared, 'match', 'matches')}.`)
    }

    const cancelled = new Set(markets.flatMap((m) => [...m.cancelled]))
    const maxFromOddsPapi = affordablePicks(oddsPapi, now, world.some((api) => !problems.has(api)))
    const picks = await savePicks(supabase, date, model, version, now, cancelled, maxFromOddsPapi)
    notes.push(`${count(picks.total, 'pick')} for ${date}, chosen from ${count(picks.checked, 'match', 'matches')}.`)
    const onSportyBet = oddsPapi
      ? await attempt({}, new Set<string>(), () => findOnSportyBet(supabase, oddsPapi, date, now))
      : new Set<string>()
    if (onSportyBet.size) notes.push(`Found ${count(onSportyBet.size, 'match', 'matches')} on SportyBet.`)
    const tickets = await attempt({}, 0, async () => {
      await settleTickets(supabase, now)
      return saveTickets(supabase, date, now, cancelled, onSportyBet)
    })
    if (tickets) notes.push(`${count(tickets, 'ticket')} for ${date}.`)
    for (const problem of new Set(problems.values())) notes.push(`Problem: ${problem}`)

    const someSourceWorked = [oddsApi, bsd, oddsPapi].some((source) => source && !problems.has(source))
    return await finish({ ok: someSourceWorked, message: notes.join(' '), date, picks: picks.total })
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

/** Results are only available for a few days. After that a match cannot be used for learning. */
async function forgetOldMatches(supabase: SupabaseClient, now: Date): Promise<void> {
  await must(
    supabase
      .from('draw_matches')
      .update({ status: 'no_result' })
      .eq('status', 'scheduled')
      .lt('kickoff', new Date(now.getTime() - 4 * DAY_MS).toISOString())
      .select('id'),
  )
}

// ─── Learning ─────────────────────────────────────────────────────────────────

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

  const rows = await allRows<Pick<MatchRow, 'league' | 'kickoff' | 'home_team' | 'away_team' | 'fair_draw' | 'is_draw'>>(
    (from, to) =>
      supabase
        .from('draw_matches')
        .select('league, kickoff, home_team, away_team, fair_draw, is_draw')
        .order('kickoff', { ascending: false })
        .order('id')
        .range(from, to),
    LEARN_FROM_NEWEST,
  )

  const model = learn(
    STARTING_MODEL,
    withoutDoubles(rows).map((r) => ({ league: r.league, fairDraw: r.fair_draw, isDraw: r.is_draw })),
    pastResults(rows.map((r) => r.league)),
  )
  const { version } = await must(
    supabase.from('draw_models').insert({ ...model, trained_on: finished }).select('version').single(),
  )
  return { model, version, trainedOn: finished, isNew: true }
}

// ─── Picks ────────────────────────────────────────────────────────────────────

async function savePicks(
  supabase: SupabaseClient,
  date: string,
  model: DrawModel,
  version: number,
  now: Date,
  cancelled: Set<string>,
  maxFromOddsPapi: number,
): Promise<{ total: number; checked: number }> {
  const matches = await allRows<MatchRow>((from, to) =>
    supabase.from('draw_matches').select('*').eq('match_date', date).order('id').range(from, to),
  )
  const current: PickRow[] = await must(supabase.from('draw_picks').select('*').eq('pick_date', date))
  const byId = new Map(matches.map((m) => [m.id, m]))
  const chance = (m: MatchRow) => predictDraw(model, m.fair_draw, m.league)

  const { picks, dropped } = choosePicks(
    withoutDoubles(matches)
      .filter((m) => m.status === 'scheduled' && !cancelled.has(m.id))
      .map((m) => ({ id: m.id, league: m.league, kickoff: m.kickoff, drawChance: chance(m), isCostly: isOddsPapiLeague(m.league) })),
    current.map((p) => ({ id: p.match_id, league: p.league, kickoff: p.kickoff, rank: p.rank, isCostly: isOddsPapiLeague(p.league) })),
    now,
    maxFromOddsPapi,
  )

  // Save first and remove second, so a failure in between can never lose the day's picks.
  if (picks.length) {
    const best = picks.filter(({ rank }) => rank <= TIPPED_PICKS).map(({ id }) => byId.get(id)!)
    const tips = await tipScores(supabase, best, chance)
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
        tip_goals: tips.get(id)?.goals ?? null,
        tip_chance: tips.get(id)?.chance ?? null,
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

/** A correct score for each match, by its id. Leagues with few goals get 0-0, and all others 1-1. */
async function tipScores(
  supabase: SupabaseClient,
  matches: MatchRow[],
  drawChance: (match: MatchRow) => number,
): Promise<Map<string, ScoreTip>> {
  const finished = await allRows<Pick<MatchRow, 'league' | 'home_goals' | 'away_goals'>>((from, to) =>
    supabase
      .from('draw_matches')
      .select('league, home_goals, away_goals')
      .in('league', [...new Set(matches.map((m) => m.league))])
      .eq('status', 'finished')
      .order('id')
      .range(from, to),
  )
  return new Map(
    matches.map((match) => {
      const results = finished.filter((m) => m.league === match.league).map((m) => m.home_goals! + m.away_goals!)
      return [match.id, tipScore(drawChance(match), goalsPerMatch(usualGoals(match.league), results))]
    }),
  )
}
