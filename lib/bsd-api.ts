// Bzzoiro Sports Data client. Docs: https://sports.bzzoiro.com/docs/football/
//
// The second source, for leagues The Odds API does not have, such as Morocco and Tunisia.
// It is free with 7,500 requests a day. The job needs a few hundred at most.

import type { BookPrice } from './draw-model'

const BASE_URL = 'https://sports.bzzoiro.com/api/v2'
const PAGE_SIZE = 200
const RETRY_WAIT_MS = 1500

export interface BsdMatch {
  id: number
  league_id: number
  home_team: string
  away_team: string
  event_date: string
  /** notstarted, finished, postponed, canceled, unresolved, or a phase such as 1st_half. */
  status: string
  home_score: number | null
  away_score: number | null
}

export interface BsdPriceRow {
  outcome: string
  decimal_odds: number | null
  bookmaker_count: number | null
  is_live: boolean | null
}

export class BsdApi {
  private readonly token: string

  constructor(token: string) {
    this.token = token
  }

  /** Every match from one date to another, in all leagues. Both dates are included. */
  async matches(from: string, to: string): Promise<BsdMatch[]> {
    const all: BsdMatch[] = []
    for (;;) {
      const page = await this.get<{ count: number; results: BsdMatch[] }>('/events/', {
        date_from: from,
        date_to: to,
        limit: String(PAGE_SIZE),
        offset: String(all.length),
      })
      all.push(...page.results)
      if (!page.results.length || all.length >= page.count) return all
    }
  }

  async price(matchId: number): Promise<{ price: BookPrice; books: number } | null> {
    const { results } = await this.get<{ results: BsdPriceRow[] }>('/odds/', { event_id: String(matchId), market: '1x2' })
    return readPrice(results)
  }

  private async get<T>(path: string, params: Record<string, string>): Promise<T> {
    let problem = ''
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await new Promise((done) => setTimeout(done, RETRY_WAIT_MS))
      let res: Response
      try {
        res = await fetch(`${BASE_URL}${path}?${new URLSearchParams(params)}`, {
          headers: { authorization: `Token ${this.token}` },
          cache: 'no-store',
          signal: AbortSignal.timeout(20_000),
        })
      } catch {
        problem = 'no answer'
        continue
      }
      if (res.ok) return (await res.json()) as T
      if (res.status === 401) throw new Error('Bzzoiro did not accept the token in BSD_API_TOKEN.')
      problem = `error ${res.status}`
      if (res.status !== 429 && res.status < 500) break
    }
    throw new Error(`The Bzzoiro request ${path} failed: ${problem}`)
  }
}

/** The average bookmaker price before kick-off, or null if any of the three outcomes is missing. */
export function readPrice(rows: BsdPriceRow[]): { price: BookPrice; books: number } | null {
  const row = (outcome: string) => rows.find((r) => r.outcome === outcome && r.is_live !== true)
  const home = row('HOME')
  const draw = row('DRAW')
  const away = row('AWAY')
  if (!home?.decimal_odds || !draw?.decimal_odds || !away?.decimal_odds) return null
  return {
    price: { home: home.decimal_odds, draw: draw.decimal_odds, away: away.decimal_odds },
    books: draw.bookmaker_count ?? 0,
  }
}
