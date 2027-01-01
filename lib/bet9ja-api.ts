// Bet9ja's booking codes. It uses what Bet9ja's own website uses. There is no official way, so it can change without
// notice. It sends no account or cookies.

import { pawaMatches } from './betpawa'
import {
  bet9jaBet,
  bet9jaPrice,
  bet9jaSlip,
  findBet9jaGame,
  inBet9jaCode,
  readBet9ja,
  type Bet9jaAnswer,
  type Bet9jaEvent,
  type Bet9jaPick,
  type Bet9jaSearch,
} from './bet9ja'
import type { LeftOut, Leg } from './convert'
import { searchTexts } from './xbet'

/** The website's version. It sends it with every request. */
const VERSION = '1.335.2.253'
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

const getCoupon = (code: string) =>
  ask<Bet9jaAnswer>(
    `https://coupon.bet9ja.com/desktop/feapi/CouponAjax/GetBookABetCouponV2?${new URLSearchParams({ couponCode: code, v_cache_version: VERSION })}`,
  )

const search = (term: string) =>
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

const getEvent = (id: number) =>
  ask<Bet9jaEvent>(
    `https://sports.bet9ja.com/mobile/feapi/PalimpsestAjax/GetEvent?EVENTID=${id}&ISCODE=0&v_cache_version=${VERSION}`,
  )

/** The games of a code, or null if Bet9ja does not know it. */
export async function loadBet9ja(code: string): Promise<{ legs: Leg[]; leftOut: LeftOut[] } | null> {
  const [answer, matches] = await Promise.all([getCoupon(code), pawaMatches()])
  return readBet9ja(answer, matches)
}

/** Bet9ja's number of a match, found by searching for a team. */
async function findGame(leg: Leg): Promise<number | null> {
  const answers: Bet9jaSearch[] = []
  for (const text of searchTexts(leg)) {
    const answer = await search(text)
    const game = findBet9jaGame(leg, [answer])
    if (game) return game
    answers.push(answer)
  }
  // One team's name is only enough once every search has been made.
  return findBet9jaGame(leg, answers, true)
}

type Found = Bet9jaPick & { leg: Leg }

/** Looks up one game, or says why it cannot be in the code. */
async function lookUp(leg: Leg): Promise<Found | LeftOut> {
  const bet = leg.isFootball ? bet9jaBet(leg) : null
  if (!bet) return { leg, reason: leg.isFootball ? 'this kind of bet cannot be converted yet' : 'only football can be converted' }
  try {
    const id = await findGame(leg)
    if (!id) return { leg, reason: 'match not found at Bet9ja' }
    const event = await getEvent(id)
    const odds = bet9jaPrice(event, bet)
    return odds ? { leg, bet, odds, event: event.D! } : { leg, reason: 'bet not at Bet9ja' }
  } catch (error) {
    console.error('[bet9ja]', error)
    return { leg, reason: 'could not look this match up at Bet9ja' }
  }
}

/** Makes a code for these games. The ones Bet9ja does not have are left out. */
export async function makeBet9ja(legs: Leg[]): Promise<{ code: string | null; legs: Leg[]; leftOut: LeftOut[] }> {
  const found: Found[] = []
  const leftOut: LeftOut[] = []
  for (let i = 0; i < legs.length; i += AT_ONCE) {
    for (const one of await Promise.all(legs.slice(i, i + AT_ONCE).map(lookUp))) {
      if ('reason' in one) leftOut.push(one)
      else if (found.some((f) => f.event.ID === one.event.ID)) leftOut.push({ leg: one.leg, reason: 'several bets on one match cannot be converted' })
      else found.push(one)
    }
  }
  if (!found.length) return { code: null, legs: [], leftOut }

  const made = await ask<{ status?: number; error?: { message?: string }; data?: Array<{ RIS?: string }> }>(
    `https://apigw.bet9ja.com/sportsbook/placebet/BookABetV2?source=mobile&v_cache_version=${VERSION}`,
    { BETSLIP: JSON.stringify(bet9jaSlip(found)), IS_PASSBET: '0' },
  )
  const code = made.data?.[0]?.RIS
  if (made.status !== 1 || !code) throw new Error(`Bet9ja did not make a code: ${made.error?.message || 'no reason given'}`)

  // Bet9ja could leave out a game without saying so.
  const inCode = inBet9jaCode(await getCoupon(code), found)
  return {
    code: inCode.size ? code : null,
    legs: found.filter((f) => inCode.has(f)).map(({ leg, odds }) => ({ ...leg, odds: Number(odds) })),
    leftOut: [...leftOut, ...found.filter((f) => !inCode.has(f)).map(({ leg }) => ({ leg, reason: 'not at Bet9ja' }))],
  }
}
