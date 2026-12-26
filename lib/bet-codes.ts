// Opens SportyBet booking codes through Manage Bet Codes. Docs: https://managebetcodes.app/docs
//
// SportyBet has no service for this itself. Opening a code costs 1 credit, and finding the odds
// costs one lookup per match, so only the site owner can use it.

import type { BookPrice } from './draw-model'

const BASE_URL = 'https://api.managebetcodes.app/v1'
const FULL_TIME_RESULT = 'football:full:goals:result_3way'
const MATCHES_PER_SEARCH = 20

/** SportyBet's countries, with the name this service uses for each. */
export const COUNTRIES: Record<string, { name: string; bookmaker: string }> = {
  gh: { name: 'Ghana', bookmaker: 'sportybet_gh' },
  ng: { name: 'Nigeria', bookmaker: 'sportybet' },
  ke: { name: 'Kenya', bookmaker: 'sportybet_ke' },
  tz: { name: 'Tanzania', bookmaker: 'sportybet_tz' },
  za: { name: 'South Africa', bookmaker: 'sportybet_za' },
}

export interface BookedMatch {
  name: string
  /** What was booked, such as "1X2, Draw". */
  pick: string
  /** Null when no home, draw and away odds were found. */
  odds: BookPrice | null
  /** Null when the match was not found. */
  kickoff: string | null
}

interface Slip {
  selections: Array<{ match: string; market: string; selection: string; sport: string }>
}

export interface FoundEvent {
  home: string
  away: string
  kickoff: string
  confidence: string
  markets?: Array<{ key: string; outcomes: Array<{ canonical_outcome: string; odds: string }> }>
}

/** Accepts a code, or the link SportyBet shares. The link also says which country it is for. */
export function readCode(text: string): { code: string; country: string | null } | null {
  const code = text.match(/shareCode=(\w+)/i)?.[1] ?? text.trim()
  if (!/^[a-z0-9]{5,10}$/i.test(code)) return null
  const country = (text.match(/[?&]c=(\w\w)\b/i) ?? text.match(/sportybet\.com\/(\w\w)\b/i))?.[1].toLowerCase()
  return { code: code.toUpperCase(), country: country && country in COUNTRIES ? country : null }
}

/** The odds for home win, draw and away win, or null if one of them is missing. */
export function readOdds(event: FoundEvent): BookPrice | null {
  const outcomes = event.markets?.find((m) => m.key.startsWith(FULL_TIME_RESULT))?.outcomes ?? []
  const price = (name: string) => Number(outcomes.find((o) => o.canonical_outcome.toLowerCase() === name)?.odds)
  const odds = { home: price('home'), draw: price('draw'), away: price('away') }
  return odds.home > 1 && odds.draw > 1 && odds.away > 1 ? odds : null
}

/** Something the owner can understand and act on, such as a wrong code or no credits left. */
export class BookingError extends Error {}

export class BetCodes {
  private readonly key: string

  constructor(key: string) {
    this.key = key
  }

  /** The football matches booked with this code. */
  async open(code: string, country: string): Promise<BookedMatch[]> {
    const { bookmaker } = COUNTRIES[country]
    const slip = await this.request<Slip>(`/view?${new URLSearchParams({ code, bookmaker })}`)
    const booked = new Map(slip.selections.filter((s) => s.sport === 'football').map((s) => [s.match, s]))
    const events = await this.find([...booked.keys()], bookmaker)
    return [...booked.values()].map((s) => {
      const event = events.get(s.match)
      return { name: s.match, pick: `${s.market}, ${s.selection}`, odds: event ? readOdds(event) : null, kickoff: event?.kickoff ?? null }
    })
  }

  /** Looks up each match with its current odds. A match that is not certain is left out. */
  private async find(names: string[], bookmaker: string): Promise<Map<string, FoundEvent>> {
    const found = new Map<string, FoundEvent>()
    for (let i = 0; i < names.length; i += MATCHES_PER_SEARCH) {
      const batch = names.slice(i, i + MATCHES_PER_SEARCH)
      const { results } = await this.request<{ results: Array<{ events: FoundEvent[] }> }>('/events/search', {
        bookmaker,
        sport: 'football',
        queries: batch.map((q) => ({ q, limit: 1 })),
        include_markets: true,
        market_filter: [`${FULL_TIME_RESULT}:any`],
        include_unbookable: true,
      })
      results.forEach(({ events: [event] }, n) => {
        if (event?.confidence === 'exact') found.set(batch[n], event)
      })
    }
    return found
  }

  private async request<T>(path: string, body?: object): Promise<T> {
    let res: Response
    try {
      res = await fetch(`${BASE_URL}${path}`, {
        method: body ? 'POST' : 'GET',
        headers: { 'x-api-key': this.key, ...(body && { 'content-type': 'application/json' }) },
        body: body && JSON.stringify(body),
        cache: 'no-store',
        signal: AbortSignal.timeout(30_000),
      })
    } catch {
      throw new BookingError('Manage Bet Codes did not answer. Please try again in a minute.')
    }
    if (res.ok) return (await res.json()) as T
    const { error } = (await res.json().catch(() => ({}))) as { error?: { code?: string; message?: string } }
    if (error?.code === 'slip_not_found') throw new BookingError('No booking was found for this code. Check the code and the country.')
    if (error?.code === 'invalid_key') throw new BookingError('Manage Bet Codes did not accept the key in BET_CODES_API_KEY.')
    throw new BookingError(`Manage Bet Codes says: ${error?.message ?? `error ${res.status}`}`)
  }
}
