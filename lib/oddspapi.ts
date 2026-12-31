// OddsPapi client. Docs: https://oddspapi.io/docs
//
// The third source, for all the leagues in the world that the first two do not have.
//
// Every request uses up one of the free plan's 250 a month, however much it returns and even if it
// fails. They reset on the 1st. Only asking how many are left is free.

import type { BookPrice } from './draw-model'

const BASE_URL = 'https://api.oddspapi.io/v4'
const FOOTBALL = '10'
/** A request for prices covers one bookmaker. This one has prices for the most leagues. */
const BOOKMAKER = '1xbet'
/** The bet on the result after 90 minutes. Its three outcomes have numbers too. */
const RESULT_BET = '101'
const HOME = '101'
const DRAW = '102'
const AWAY = '103'

/** Two requests of the same kind have to be at least half a second apart. */
const PAUSE_MS = 600
const RETRY_WAIT_MS = 3000
/** For all requests of a run together, so slow answers can never hold up the day's picks. */
const MAX_TOTAL_MS = 180_000

export const LEAGUES_PER_REQUEST = 5
export const UPCOMING = 0
export const FINISHED = 2

export interface OddsPapiMatch {
  fixtureId: string
  tournamentId: number
  tournamentName: string
  /** The country, or something like "International Clubs". */
  categoryName: string
  /** 0 upcoming, 1 live, 2 finished, 3 cancelled, 4 removed. */
  statusId: number
  /** True when our bookmaker has prices for it. */
  hasOdds: boolean
  startTime: string
  participant1Name: string
  participant2Name: string
}

export interface OddsPapiPrices {
  fixtureId: string
  bookmakerOdds?: Record<
    string,
    {
      bookmakerIsActive: boolean
      suspended: boolean
      markets: Record<
        string,
        { marketActive: boolean; outcomes: Record<string, { players: Record<string, { active: boolean; price: number }> }> }
      >
    }
  >
}

type Periods = Record<string, { participant1Score: number; participant2Score: number }>
/** Their documentation shows the periods in `scores`, and their examples read them from `scores.periods`. */
export interface OddsPapiScores {
  scores: Periods | { periods: Periods }
}

/** Something that every other request would run into as well, such as a bad key or no requests left. */
export class OddsPapiBlocked extends Error {}

export class OddsPapi {
  /** Requests left this month. Unknown until readLimit has run. */
  requestsLeft: number | null = null
  requestsSpent = 0
  private readonly key: string
  private msLeft = MAX_TOTAL_MS
  private list: { from: string; before: string; matches: OddsPapiMatch[] } | null = null

  constructor(key: string) {
    this.key = key
  }

  /** Free: finds out how many requests are left this month. */
  async readLimit(): Promise<void> {
    const account = await this.get<{
      subscriptions: Array<{ is_active: boolean; request_limit: number; request_count: number }>
    }>('/account', {}, 0)
    const plan = account?.subscriptions.find((s) => s.is_active)
    if (!plan) throw new OddsPapiBlocked('The OddsPapi account has no active plan.')
    this.requestsLeft = Math.max(0, plan.request_limit - plan.request_count)
  }

  /**
   * Every football match in the world from one date up to, but not including, another. Saving results
   * and looking up prices both need this list, so it is kept: asking again would cost another request.
   */
  async matches(from: string, before: string): Promise<OddsPapiMatch[]> {
    if (!this.list || from < this.list.from || before > this.list.before) {
      const params = { sportId: FOOTBALL, from, to: before, bookmakers: BOOKMAKER }
      const matches = (await this.get<OddsPapiMatch[]>('/fixtures', params)) ?? []
      this.list = { from, before, matches: matches.filter(isComplete) }
    }
    return this.list.matches
  }

  /** The matches of one day that SportyBet has prices for. Costs one request. */
  async sportyBetMatches(from: string, before: string): Promise<OddsPapiMatch[]> {
    const params = { sportId: FOOTBALL, from, to: before, bookmakers: 'sportybet' }
    const matches = (await this.get<OddsPapiMatch[]>('/fixtures', params)) ?? []
    return matches.filter((m) => isComplete(m) && m.hasOdds)
  }

  /** Prices for the upcoming matches of at most 5 leagues, by the id of the match. */
  async prices(leagueIds: number[]): Promise<Map<string, BookPrice>> {
    const params = { tournamentIds: leagueIds.join(','), bookmaker: BOOKMAKER }
    const matches = (await this.get<OddsPapiPrices[]>('/odds-by-tournaments', params)) ?? []
    return new Map(
      matches.flatMap((m) => {
        const price = readPrices(m)
        return price ? [[m.fixtureId, price] as const] : []
      }),
    )
  }

  async score(matchId: string): Promise<{ home: number; away: number } | null> {
    const answer = await this.get<OddsPapiScores>('/scores', { fixtureId: matchId })
    return answer && readScore(answer)
  }

  /** Null means that there is nothing to show. */
  private async get<T>(path: string, params: Record<string, string>, cost = 1): Promise<T | null> {
    let problem = ''
    for (let attempt = 0; attempt < 2; attempt++) {
      await new Promise((done) => setTimeout(done, attempt > 0 ? RETRY_WAIT_MS : PAUSE_MS))
      const reply = await this.send(path, params)
      this.requestsSpent += cost
      if (this.requestsLeft !== null) this.requestsLeft = Math.max(0, this.requestsLeft - cost)

      if (!reply || (reply.status === 200 && reply.body === null)) {
        problem = reply ? 'an answer that breaks off' : 'no answer'
        continue
      }
      if (reply.status === 200) return reply.body as T

      const code = (reply.body as { error?: { code?: string } } | null)?.error?.code ?? ''
      if (reply.status === 404 && code.endsWith('NOT_FOUND')) return null
      if (code === 'REQUEST_LIMIT_EXCEEDED') {
        this.requestsLeft = 0
        throw new OddsPapiBlocked("This month's OddsPapi requests are used up. They reset on the 1st.")
      }
      if (reply.status === 401) throw new OddsPapiBlocked('OddsPapi did not accept the key in ODDSPAPI_KEY.')
      problem = `error ${reply.status}${code ? ` ${code}` : ''}`
      if (reply.status === 403) throw new OddsPapiBlocked(`OddsPapi refused the request ${path}: ${problem}`)
      if (reply.status !== 429 && reply.status < 500) break
    }
    throw new Error(`The OddsPapi request ${path} failed: ${problem}`)
  }

  private async send(path: string, params: Record<string, string>): Promise<{ status: number; body: unknown } | null> {
    if (this.msLeft <= 0) throw new OddsPapiBlocked('OddsPapi took too long to answer.')
    const started = Date.now()
    try {
      const res = await fetch(`${BASE_URL}${path}?${new URLSearchParams({ ...params, apiKey: this.key })}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(this.msLeft),
      })
      return { status: res.status, body: await res.json().catch(() => null) }
    } catch {
      // The error text can contain the address, and the address contains the key.
      return null
    } finally {
      this.msLeft -= Date.now() - started
    }
  }
}

/** One match without a name, somewhere in the world, must not spoil the rest. */
const isComplete = (m: OddsPapiMatch) =>
  Boolean(m.categoryName && m.tournamentName && m.startTime && m.participant1Name && m.participant2Name)

/** Our bookmaker's home, draw and away prices, or null unless all three can be relied on. */
export function readPrices(match: OddsPapiPrices): BookPrice | null {
  const book = match.bookmakerOdds?.[BOOKMAKER]
  const bet = book?.markets?.[RESULT_BET]
  if (!book?.bookmakerIsActive || book.suspended || !bet?.marketActive) return null
  const priceOf = (outcome: string) => {
    const price = bet.outcomes?.[outcome]?.players?.['0']
    return price?.active ? price.price : null
  }
  const home = priceOf(HOME)
  const draw = priceOf(DRAW)
  const away = priceOf(AWAY)
  return home && draw && away ? { home, draw, away } : null
}

/** The score after 90 minutes, because that is when a draw counts. */
export function readScore({ scores }: OddsPapiScores): { home: number; away: number } | null {
  const periods = ('periods' in scores ? scores.periods : scores) as Periods
  const end = periods.fulltime ?? periods.result
  return Number.isInteger(end?.participant1Score) && Number.isInteger(end.participant2Score)
    ? { home: end.participant1Score, away: end.participant2Score }
    : null
}
