// The Odds API client. Docs: https://the-odds-api.com/liveapi/guides/v4/
//
// What a request costs:
//   league list and fixture list   free
//   odds                           1 credit per league
//   results                        2 credits per league (covers the last 3 days)
//
// The free plan has 500 credits a month and resets on the 1st.

import type { BookPrice } from './draw-model'

const BASE_URL = 'https://api.the-odds-api.com/v4'
const RETRY_WAITS_MS = [1000, 2000]

export const ODDS_COST = 1
export const RESULTS_COST = 2

export interface Fixture {
  id: string
  sport_key: string
  commence_time: string
  home_team: string
  away_team: string
}

export interface FixtureOdds extends Fixture {
  bookmakers: Array<{
    key: string
    markets: Array<{ key: string; outcomes: Array<{ name: string; price: number }> }>
  }>
}

export interface FixtureResult extends Fixture {
  completed: boolean
  scores: Array<{ name: string; score: string }> | null
}

/** Something that stops the whole job, such as a bad key or no credits left. */
export class OddsApiBlocked extends Error {}

export class OddsApi {
  /** Credits left this month. Unknown until the first reply. */
  creditsLeft: number | null = null
  creditsSpent = 0
  private readonly key: string

  constructor(key: string) {
    this.key = key
  }

  /** Football leagues that are in season right now. */
  async activeLeagues(): Promise<string[]> {
    const sports = await this.get<Array<{ key: string; active: boolean }>>('/sports', {}, 0)
    return sports.filter((s) => s.active && s.key.startsWith('soccer_')).map((s) => s.key)
  }

  fixtures(league: string, from: Date, to: Date): Promise<Fixture[]> {
    return this.get(`/sports/${league}/events`, { commenceTimeFrom: iso(from), commenceTimeTo: iso(to) }, 0)
  }

  odds(league: string, from: Date, to: Date): Promise<FixtureOdds[]> {
    const params = {
      regions: 'eu',
      markets: 'h2h',
      oddsFormat: 'decimal',
      commenceTimeFrom: iso(from),
      commenceTimeTo: iso(to),
    }
    return this.get(`/sports/${league}/odds`, params, ODDS_COST)
  }

  results(league: string): Promise<FixtureResult[]> {
    return this.get(`/sports/${league}/scores`, { daysFrom: '3' }, RESULTS_COST)
  }

  private async get<T>(path: string, params: Record<string, string>, cost: number): Promise<T> {
    const query = new URLSearchParams({ ...params, apiKey: this.key })
    let problem = ''
    for (let attempt = 0; attempt <= RETRY_WAITS_MS.length; attempt++) {
      if (attempt > 0) await new Promise((done) => setTimeout(done, RETRY_WAITS_MS[attempt - 1]))

      let res: Response
      try {
        res = await fetch(`${BASE_URL}${path}?${query}`, {
          cache: 'no-store',
          signal: AbortSignal.timeout(15_000),
        })
      } catch {
        // The error text can contain the address, and the address contains the key.
        problem = 'no answer'
        continue
      }

      const left = res.headers.get('x-requests-remaining')
      if (left !== null && left !== '') this.creditsLeft = Number(left)
      if (res.ok) {
        // The reply says what the request really cost. An empty reply, for example, is free.
        this.creditsSpent += Number(res.headers.get('x-requests-last') ?? cost)
        return (await res.json()) as T
      }

      const body = (await res.json().catch(() => ({}))) as { message?: string; error_code?: string }
      if (body.error_code === 'OUT_OF_USAGE_CREDITS') {
        this.creditsLeft = 0
        throw new OddsApiBlocked("This month's Odds API credits are used up. They reset on the 1st.")
      }
      if (res.status === 401 || res.status === 403) {
        throw new OddsApiBlocked('The Odds API did not accept the key in ODDS_API_KEY.')
      }
      problem = `error ${res.status}${body.error_code ? ` ${body.error_code}` : ''}`
      const worthRetrying = res.status === 429 || res.status >= 500
      if (!worthRetrying) break
    }
    throw new Error(`The Odds API request ${path} failed: ${problem}`)
  }
}

/** The API wants times without milliseconds. */
const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z')

/** Home, draw and away prices from every bookmaker that has all three. */
export function pricesOf(match: FixtureOdds): BookPrice[] {
  return match.bookmakers.flatMap((book) => {
    const outcomes = book.markets.find((m) => m.key === 'h2h')?.outcomes ?? []
    const price = (name: string) => outcomes.find((o) => o.name === name)?.price
    const home = price(match.home_team)
    const draw = price('Draw')
    const away = price(match.away_team)
    return home && draw && away ? [{ home, draw, away }] : []
  })
}

/** The final score, or null if the match has not finished. */
export function finalScore(match: FixtureResult): { home: number; away: number } | null {
  if (!match.completed || !match.scores) return null
  const goals = (team: string) => Number(match.scores!.find((s) => s.name === team)?.score ?? NaN)
  const home = goals(match.home_team)
  const away = goals(match.away_team)
  return Number.isInteger(home) && Number.isInteger(away) ? { home, away } : null
}
