// Bet9ja's booking codes. It uses what Bet9ja's own website uses. There is no official way, so it can change without
// notice. It sends no account or cookies.

import {
  BET9JA_VERSION as VERSION,
  couponUrl,
  bet9jaBet,
  bet9jaPrice,
  bet9jaSlip,
  findBet9jaGame,
  inBet9jaCode,
  type Bet9jaAnswer,
  type Bet9jaEvent,
  type Bet9jaPick,
  type Bet9jaSearch,
  type Bet9jaSearchGame,
} from './bet9ja.ts'
import type { LeftOut, Leg } from './convert.ts'
import { searchTexts } from './xbet.ts'

/** Requests at the same time. */
const AT_ONCE = 4

/** With `form`, the request is a POST as the website's forms send it. */
async function ask<T>(url: string, form?: Record<string, string>): Promise<T> {
  const path = new URL(url).pathname
  const res = await fetch(url, {
    method: form ? 'POST' : 'GET',
    headers: {
      accept: 'application/json, text/plain, */*',
      'accept-language': 'en-US,en;q=0.9',
      ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  const text = await res.text()
  try {
    if (res.ok) return JSON.parse(text) as T
  } catch {
    // Not JSON, such as a block page.
  }
  // The start of the answer says why.
  throw new Error(`Bet9ja answered ${path} with ${res.status}: ${text.slice(0, 300)}`)
}

export const getCoupon = (code: string) => ask<Bet9jaAnswer>(couponUrl(code))

export type Bet9jaRequest = typeof ask
export class Bet9jaLookupError extends Error {
  constructor(leg: Leg) {
    super(`Bet9ja did not return odds for ${leg.teams} (${leg.bet}). No code was submitted. Please try again later.`)
  }
}

const search = (term: string, ask: Bet9jaRequest) =>
  ask<Bet9jaSearch>(`https://apigw.bet9ja.com/sportsbook/search/SearchV2?source=mobile&v_cache_version=${VERSION}`, {
    TERM: term,
    START: '0',
    ROWS: '100000',
    ISCOMPETITION: '0',
    ISEVENT: '1',
    ISTEAM: '0',
    GROUPBYFIELD: 'sp_id',
    GROUPBYLIMIT: '11',
  })

export const getEvent = (id: number, request: Bet9jaRequest = ask) =>
  request<Bet9jaEvent>(
    `https://sports.bet9ja.com/mobile/feapi/PalimpsestAjax/GetEvent?EVENTID=${id}&ISCODE=0&v_cache_version=${VERSION}`,
  )

/** Keep the matched search row because it already includes common markets. */
async function findGame(leg: Leg, request: Bet9jaRequest): Promise<Bet9jaSearchGame | undefined> {
  const answers: Bet9jaSearch[] = []
  for (const text of searchTexts(leg)) {
    const answer = await search(text, request)
    const game = findBet9jaGame(leg, [answer])
    if (game) return answer.D?.S?.['1']?.E?.find((row) => row.ID === game)
    answers.push(answer)
  }
  // One team's name is only enough once every search has been made.
  const id = findBet9jaGame(leg, answers, true)
  return answers.flatMap((answer) => answer.D?.S?.['1']?.E ?? []).find((row) => row.ID === id)
}

type Found = Bet9jaPick & { leg: Leg }
type RecoverMarket = (id: number, sid: string) => Promise<Bet9jaEvent | null>

async function eventFor(game: Bet9jaSearchGame, sid: string, request: Bet9jaRequest, recover?: RecoverMarket) {
  const { C, GN, SG } = game
  if (C && GN && SG && game.O?.[sid] !== undefined) return { ...game, C, GN, SG }
  // An add-on search can resolve the event ID even when server search failed.
  // Use that ID to request only the missing market before creating any code.
  let event = await getEvent(game.ID, request).catch(() => null)
  if (recover && (event?.D?.ID !== game.ID || !event.D.O)) event = await recover(game.ID, sid)
  if (event?.D?.ID !== game.ID || !event.D.O) throw new Error('Bet9ja did not return the requested event odds')
  return event.D
}

/** Looks up one game, or says why it cannot be in the code. */
async function lookUp(leg: Leg, request: Bet9jaRequest, recover?: RecoverMarket): Promise<Found | LeftOut> {
  const bet = leg.isFootball ? bet9jaBet(leg) : null
  if (!bet) return { leg, reason: leg.isFootball ? 'this kind of bet cannot be converted yet' : 'only football can be converted' }
  try {
    const game = await findGame(leg, request)
    if (!game) return { leg, reason: 'match not found at Bet9ja' }
    const event = await eventFor(game, bet.sid, request, recover)
    const odds = bet9jaPrice({ D: event }, bet)
    return odds ? { leg, bet, odds, event } : { leg, reason: 'bet not at Bet9ja' }
  } catch (error) {
    console.error('[bet9ja]', error)
    throw new Bet9jaLookupError(leg)
  }
}

/** Makes a code for these games. The ones Bet9ja does not have are left out. */
export async function makeBet9ja(
  legs: Leg[],
  request: Bet9jaRequest = ask,
  recover?: RecoverMarket,
  verify?: (code: string) => Promise<string[]>,
): Promise<{
  code: string | null; legs: Leg[]; leftOut: LeftOut[]; unverified?: boolean
}> {
  const found: Found[] = []
  const leftOut: LeftOut[] = []
  for (let i = 0; i < legs.length; i += AT_ONCE) {
    for (const one of await Promise.all(legs.slice(i, i + AT_ONCE).map((leg) => lookUp(leg, request, recover)))) {
      if ('reason' in one) {
        leftOut.push(one)
      } else if (found.some((f) => f.event.ID === one.event.ID)) leftOut.push({ leg: one.leg, reason: 'several bets on one match cannot be converted' })
      else found.push(one)
    }
  }
  if (!found.length) return { code: null, legs: [], leftOut }

  const made = await request<{ status?: number; error?: { message?: string }; data?: Array<{ RIS?: string }> }>(
    `https://apigw.bet9ja.com/sportsbook/placebet/BookABetV2?source=mobile&v_cache_version=${VERSION}`,
    { BETSLIP: JSON.stringify(bet9jaSlip(found)), IS_PASSBET: '0' },
  )
  const code = made.data?.[0]?.RIS
  if (made.status !== 1 || typeof code !== 'string' || !/^[A-Z0-9]{5,10}$/i.test(code)) {
    throw new Error(`Bet9ja did not make a code: ${made.error?.message || 'no reason given'}`)
  }

  // Bet9ja could leave out a game without saying so.
  // A new code may not be readable at once, so the check is tried a few times.
  let keys: string[] = []
  for (const wait of [0, 1500, 3000]) {
    await new Promise((resolve) => setTimeout(resolve, wait))
    const coupon = await request<Bet9jaAnswer>(couponUrl(code)).catch(() => null)
    keys = Object.keys(coupon?.D?.O ?? {})
    if (!keys.length && verify) keys = await verify(code).catch(() => [])
    if (keys.length) break
  }
  if (!keys.length) {
    // The booking succeeded. Never submit it twice or claim the picks were verified.
    return { code, unverified: true, legs: found.map(({ leg }) => ({ ...leg, odds: null })), leftOut }
  }
  const inCode = inBet9jaCode(keys, found)
  return {
    code: inCode.size ? code : null,
    legs: found.filter((f) => inCode.has(f)).map(({ leg, odds }) => ({ ...leg, odds: Number(odds) })),
    leftOut: [...leftOut, ...found.filter((f) => !inCode.has(f)).map(({ leg }) => ({ leg, reason: 'not at Bet9ja' }))],
  }
}
