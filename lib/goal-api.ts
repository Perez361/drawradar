// GOAL API client. Docs: https://goal-api.com/documentation
//
// The second free source for scores. It helps out when KickoffAPI is down or does not have a match. The
// free plan has 1,000 requests a day. A request gives 50 matches, so a whole day takes about 10.

import type { WorldMatch } from './world-scores'

const BASE_URL = 'https://api.goal-api.com/v1'
const PAGE_SIZE = 50
/** Pages asked for at the same time. */
const AT_ONCE = 5
const RETRY_WAIT_MS = 2000

export interface GoalRow {
  kickoffUtc: string
  countryName: string
  homeTeamName: string
  awayTeamName: string
  matchStatus: string
  homeTeamScore: string | null
  awayTeamScore: string | null
}

interface Page {
  data: GoalRow[]
  pagination: { total: number }
}

export class GoalApi {
  private readonly key: string
  private readonly days = new Map<string, WorldMatch[]>()

  constructor(key: string) {
    this.key = key
  }

  /** Every match in the world on these days. Each day is only asked for once. */
  async matches(dates: Iterable<string>): Promise<WorldMatch[]> {
    const all: WorldMatch[] = []
    for (const date of new Set(dates)) {
      if (!this.days.has(date)) this.days.set(date, await this.matchesOn(date))
      all.push(...this.days.get(date)!)
    }
    return all
  }

  private async matchesOn(date: string): Promise<WorldMatch[]> {
    const first = await this.page(date, 0)
    const rows = [...first.data]
    for (let start = PAGE_SIZE; start < first.pagination.total; start += AT_ONCE * PAGE_SIZE) {
      const offsets = Array.from({ length: AT_ONCE }, (_, i) => start + i * PAGE_SIZE)
      const pages = await Promise.all(
        offsets.filter((offset) => offset < first.pagination.total).map((offset) => this.page(date, offset)),
      )
      rows.push(...pages.flatMap((page) => page.data))
    }
    return rows.flatMap(readRow)
  }

  private async page(date: string, offset: number): Promise<Page> {
    let problem = ''
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await new Promise((done) => setTimeout(done, RETRY_WAIT_MS))
      let res: Response
      try {
        res = await fetch(`${BASE_URL}/fixtures/date/${date}?limit=${PAGE_SIZE}&offset=${offset}`, {
          headers: { authorization: `Bearer ${this.key}` },
          cache: 'no-store',
          signal: AbortSignal.timeout(20_000),
        })
      } catch {
        problem = 'no answer'
        continue
      }
      const body = (await res.json().catch(() => null)) as (Page & { error?: { code?: string } }) | null
      if (res.ok && body?.data && body.pagination) return body
      if (res.status === 401) throw new Error('GOAL API did not accept the key in GOAL_API_KEY.')
      problem = res.ok ? 'an answer that breaks off' : `error ${res.status}${body?.error?.code ? ` ${body.error.code}` : ''}`
      if (!res.ok && res.status < 500) break
    }
    throw new Error(`The GOAL API request failed: ${problem}`)
  }
}

/** One incomplete match, somewhere in the world, must not spoil the rest. */
export function readRow(row: GoalRow): WorldMatch[] {
  const { homeTeamName: home_team, awayTeamName: away_team, kickoffUtc: kickoff } = row
  if (!home_team || !away_team || !kickoff) return []
  const [home, away] = [Number(row.homeTeamScore || NaN), Number(row.awayTeamScore || NaN)]
  const isOver = row.matchStatus === 'FINISHED' && Number.isInteger(home) && Number.isInteger(away)
  return [{ kickoff, country: row.countryName ?? '', home_team, away_team, score: isOver ? { home, away } : null }]
}
