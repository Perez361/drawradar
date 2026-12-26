// KickoffAPI client. Docs: https://kickoffapi.com/api-reference.html
//
// The free source for scores. It has nearly every league in the world, and one request covers a whole
// day. The free plan has 100 requests a day, and the job needs about 5. In return the site has to show
// "Powered by KickoffAPI", which is in app/components/Footer.tsx.
//
// This uses version 1 of their API, because only that one has the country and the score after 90 minutes.

import type { RealMatch } from './team-names'

const BASE_URL = 'https://api.kickoffapi.com/api/v1'
const PAGE_SIZE = 2000
const RETRY_WAIT_MS = 2000

/** Full time, after extra time, and after penalties. All three have a score after 90 minutes. */
const OVER = ['FT', 'AET', 'PEN']

export interface KickoffMatch extends RealMatch {
  /** The score after 90 minutes, which is when a draw counts. Null if the match is not over. */
  score: { home: number; away: number } | null
}

export interface KickoffRow {
  fixture: { date: string; status: { short: string } }
  league: { country: string }
  teams: { home: { name: string }; away: { name: string } }
  score: { fulltime: { home: number | null; away: number | null } }
}

export class KickoffApi {
  private readonly key: string
  private readonly days = new Map<string, KickoffMatch[]>()

  constructor(key: string) {
    this.key = key
  }

  /** Every match in the world on these days. Each day is only asked for once. */
  async matches(dates: Iterable<string>): Promise<KickoffMatch[]> {
    const all: KickoffMatch[] = []
    for (const date of new Set(dates)) {
      if (!this.days.has(date)) this.days.set(date, await this.matchesOn(date))
      all.push(...this.days.get(date)!)
    }
    return all
  }

  private async matchesOn(date: string): Promise<KickoffMatch[]> {
    const rows: KickoffRow[] = []
    for (;;) {
      const page = await this.get({ date, format: 'nested', limit: String(PAGE_SIZE), cursor: String(rows.length) })
      rows.push(...page)
      if (page.length < PAGE_SIZE) return rows.flatMap(readRow)
    }
  }

  private async get(params: Record<string, string>): Promise<KickoffRow[]> {
    let problem = ''
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await new Promise((done) => setTimeout(done, RETRY_WAIT_MS))
      let res: Response
      try {
        res = await fetch(`${BASE_URL}/fixtures?${new URLSearchParams(params)}`, {
          headers: { 'x-api-key': this.key },
          cache: 'no-store',
          signal: AbortSignal.timeout(30_000),
        })
      } catch {
        problem = 'no answer'
        continue
      }
      const body = (await res.json().catch(() => null)) as { response?: KickoffRow[]; code?: string } | null
      if (res.ok && body?.response) return body.response
      if (res.status === 401) throw new Error('KickoffAPI did not accept the key in KICKOFF_API_KEY.')
      problem = res.ok ? 'an answer that breaks off' : `error ${res.status}${body?.code ? ` ${body.code}` : ''}`
      if (!res.ok && res.status < 500) break
    }
    throw new Error(`The KickoffAPI request failed: ${problem}`)
  }
}

/** One incomplete match, somewhere in the world, must not spoil the rest. */
export function readRow(row: KickoffRow): KickoffMatch[] {
  const [home_team, away_team, kickoff] = [row.teams?.home?.name, row.teams?.away?.name, row.fixture?.date]
  if (!home_team || !away_team || !kickoff) return []
  const { home, away } = row.score?.fulltime ?? {}
  const isOver = OVER.includes(row.fixture.status?.short) && Number.isInteger(home) && Number.isInteger(away)
  return [
    { kickoff, country: row.league?.country ?? '', home_team, away_team, score: isOver ? { home: home!, away: away! } : null },
  ]
}
