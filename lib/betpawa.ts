// betPawa's booking codes. Unlike the others it answers our server, so this needs nothing on the visitor's device.
// It uses what betPawa's own website uses. There is no official way, so it can change without notice.

import { MAX_GAMES, missingIn, type LeftOut, type Leg } from './convert'
import { PAWA_BETS } from './pawa-bets'
import type { KnownMatch } from './xbet'

const BASE_URL = 'https://www.betpawa.com.gh/api/sportsbook'
const HEADERS = {
  accept: 'application/json',
  'content-type': 'application/json',
  'x-pawa-brand': 'betpawa-ghana',
  'x-pawa-language': 'en',
}
const FOOTBALL = '2'
const PAGE_SIZE = 100
const MAX_PAGES = 15
/** New matches are added during the day, but not every minute. */
const KEEP_LIST_MS = 10 * 60_000
/** Requests at the same time. */
const AT_ONCE = 6

interface PawaEvent {
  id: string
  name: string
  startTime: string
  widgets?: Array<{ id: string; type: string }>
}
export interface PawaMarket {
  marketType: { id: string; displayName?: string }
  row: Array<{ prices: PawaPrice[] }>
}
interface PawaPrice {
  id: string
  typeId: string
  odds: number
  suspended: boolean
  handicap?: string
}
interface PawaCode {
  items: Array<{
    eventInfo: { id: string; startTime: string; participants: Array<{ name: string; position: number }> }
    selections: Array<{ market: { typeId: string; displayName: string }; selectionInfo: { typeId: string; displayName: string; handicap?: string } }>
    odds?: { price?: number }
  }>
}

async function ask<T>(path: string, body?: unknown): Promise<T | null> {
  const res = await fetch(BASE_URL + path, {
    method: body ? 'POST' : 'GET',
    headers: HEADERS,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(20_000),
  })
  // A wrong or expired code.
  if (res.status === 400 || res.status === 404) return null
  if (!res.ok) throw new Error(`betPawa answered with error ${res.status}.`)
  return (await res.json()) as T
}

// ─── Lines ────────────────────────────────────────────────────────────────────

const EUROPEAN = ['14', '65', '87']
const ASIAN = ['16', '66', '88']
const HOME = '1714'

/** betPawa's way to write a line, such as "Home -1", as Sportradar writes it, such as "hcp=0:1". */
export function lineOf(market: string, outcome: string, handicap: string): string {
  if (!handicap) return ''
  if (EUROPEAN.includes(market)) {
    const [side, goals] = handicap.split(' ')
    const lead = Number(goals) * (side === 'Home' ? 1 : -1)
    return `hcp=${Math.max(lead, 0)}:${Math.max(-lead, 0)}`
  }
  if (ASIAN.includes(market)) return `hcp=${Number(handicap) * (outcome === HOME ? 1 : -1) || 0}`
  return `total=${Number(handicap)}`
}

/** The price of a bet in a match of betPawa, or null if it is not there. */
export function findPrice(leg: Leg, markets: PawaMarket[]): PawaPrice | null {
  const [, pawaMarket, outcomes] = PAWA_BETS.find(([market]) => String(market) === leg.market) ?? []
  const typeId = outcomes?.[leg.outcome]
  if (!pawaMarket || !typeId) return null
  const prices = markets.filter((m) => m.marketType.id === String(pawaMarket)).flatMap((m) => m.row.flatMap((r) => r.prices))
  return (
    prices.find((p) => p.typeId === String(typeId) && !p.suspended && lineOf(leg.market, leg.outcome, p.handicap ?? '') === leg.line) ??
    null
  )
}

// ─── Codes ────────────────────────────────────────────────────────────────────

const numberOf = (event: PawaEvent) => event.widgets?.find((w) => w.type === 'SPORTRADAR')?.id

let list: { at: number; events: PawaEvent[] } | null = null

/** All coming football matches, with Sportradar's number of each. */
async function comingMatches(): Promise<PawaEvent[]> {
  if (list && Date.now() - list.at < KEEP_LIST_MS) return list.events
  const events: PawaEvent[] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = { eventType: 'UPCOMING', categories: [FOOTBALL], zones: {}, hasOdds: true }
    const q = JSON.stringify({ queries: [{ query, view: { marketTypes: [] }, skip: page * PAGE_SIZE, take: PAGE_SIZE }] })
    const answer = await ask<{ responses: Array<{ responses?: PawaEvent[] }> }>(`/v4/events/lists/by-queries?q=${encodeURIComponent(q)}`)
    const found = answer?.responses[0]?.responses ?? []
    events.push(...found)
    if (found.length < PAGE_SIZE) break
  }
  if (events.length) list = { at: Date.now(), events }
  return events
}

/** The games of a code, or null if betPawa does not know it. */
export async function loadPawa(code: string): Promise<{ legs: Leg[]; leftOut: LeftOut[] } | null> {
  const [slip, matches] = await Promise.all([ask<PawaCode>(`/v3/booking-number/${encodeURIComponent(code)}`), comingMatches()])
  if (!slip) return null
  const numbers = new Map(matches.map((e) => [e.id, numberOf(e)]))
  const legs: Leg[] = []
  const leftOut: LeftOut[] = []
  for (const { eventInfo, selections, odds } of slip.items) {
    for (const { market, selectionInfo } of selections) {
      const bet = PAWA_BETS.find(([, pawaMarket]) => String(pawaMarket) === market.typeId)
      const outcome = bet && Object.keys(bet[2]).find((o) => String(bet[2][o]) === selectionInfo.typeId)
      const [home, away] = [...eventInfo.participants].sort((a, b) => a.position - b.position)
      const match = numbers.get(eventInfo.id)
      const handicap = selectionInfo.handicap ?? ''
      const leg: Leg = {
        match: match ?? '',
        market: bet ? String(bet[0]) : '',
        line: bet && outcome ? lineOf(String(bet[0]), outcome, handicap) : '',
        outcome: outcome ?? '',
        isFootball: true,
        kickoff: Date.parse(eventInfo.startTime),
        teams: `${home?.name} vs ${away?.name}`,
        bet: `${market.displayName}: ${selectionInfo.displayName.replace('{formattedHandicap}', handicap)}`,
        // The odds belong to the whole item, which can be several bets on one match.
        odds: (selections.length === 1 && odds?.price) || null,
      }
      // Several bets on one match pay less together than one by one, and other bookmakers may not allow it.
      if (selections.length > 1) leftOut.push({ leg, reason: 'several bets on one match cannot be converted' })
      else if (leg.kickoff <= Date.now()) leftOut.push({ leg, reason: 'already started' })
      else if (!match) leftOut.push({ leg, reason: 'betPawa does not say which match this is elsewhere' })
      else if (!outcome) leftOut.push({ leg, reason: 'this kind of bet cannot be converted' })
      else legs.push(leg)
    }
  }
  return { legs, leftOut }
}

/** Makes a code for these games. The ones betPawa does not have are left out. */
export async function makePawa(wanted: Leg[]): Promise<{ code: string | null; legs: Leg[]; leftOut: LeftOut[] }> {
  const legs = wanted.slice(0, MAX_GAMES)
  const matches = new Map((await comingMatches()).map((e) => [numberOf(e), e]))
  const leftOut: LeftOut[] = []
  const found: Array<{ leg: Leg; price: PawaPrice }> = []
  for (let i = 0; i < legs.length; i += AT_ONCE) {
    await Promise.all(
      legs.slice(i, i + AT_ONCE).map(async (leg) => {
        const event = leg.isFootball ? matches.get(leg.match) : undefined
        if (!event) return leftOut.push({ leg, reason: 'match not at betPawa' })
        const detail = await ask<{ markets?: PawaMarket[] }>(`/v4/events/${event.id}`)
        const price = findPrice(leg, detail?.markets ?? [])
        if (price) found.push({ leg, price })
        else leftOut.push({ leg, reason: 'bet not at betPawa' })
      }),
    )
  }
  if (!found.length) return { code: null, legs: [], leftOut }
  // Several games were looked up at the same time, so this puts them back in their order.
  found.sort((a, b) => legs.indexOf(a.leg) - legs.indexOf(b.leg))
  const selections = found.map(({ price }) => ({ type: 'SINGLE', selections: [Number(price.id)] }))
  const made = await ask<{ code: string }>('/v3/booking-number', { selections: { selections } })
  if (!made) throw new Error('betPawa did not make a code for these games.')
  const check = await loadPawa(made.code)
  const inCode = found.map(({ leg, price }) => ({ ...leg, odds: price.odds }))
  const missing = missingIn(inCode, check?.legs ?? [], 'betPawa')
  return {
    code: made.code,
    legs: inCode.filter((l) => !missing.some((m) => m.leg === l)),
    leftOut: [...leftOut, ...missing],
  }
}

/** Coming matches with Sportradar's numbers, to recognise the games of another bookmaker. */
export async function pawaMatches(): Promise<KnownMatch[]> {
  return (await comingMatches()).flatMap((event) => {
    const match = numberOf(event)
    const [home_team, away_team] = event.name.split(/\s+(?:-|vs\.?)\s+/i)
    return match && away_team ? [{ match, home_team, away_team, kickoff: event.startTime }] : []
  })
}
