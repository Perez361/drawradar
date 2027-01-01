// 1xBet's booking codes. It uses what 1xBet's own website uses. There is no official way, so it can change
// without notice. 1xBet refuses requests from the US, so only routes that run elsewhere can use this, see
// vercel.json. It sends no account or cookies.

import { pawaMatches } from './betpawa'
import type { LeftOut, Leg } from './convert'
import {
  findXbetGame,
  partIn,
  readXbet,
  searchTexts,
  xbetBet,
  xbetPrice,
  type Part,
  type XbetAnswer,
  type XbetBet,
  type XbetMarkets,
  type XbetSearch,
} from './xbet'

const BASE_URL = 'https://1xbet.com.gh/service-api'
/** What the website sends along for Ghana. */
const SITE = { cfView: '3', fcountry: '48', gr: '576', grMode: '4', lng: 'en', ref: '1' }
/**
 * What the website says about itself with every request. It also sends "x-hd", a long value its own script makes.
 * That is left out on purpose.
 */
const HEADERS = {
  accept: 'application/json, text/plain, */*',
  'content-type': 'application/json',
  'is-srv': 'false',
  'x-app-n': '__BETTING_APP__',
  'x-requested-with': 'XMLHttpRequest',
  'x-svc-source': '__BETTING_APP__',
}
/** An address as the website writes it: names in order, and commas as they are. */
const address = (path: string, params: Record<string, string>) =>
  `${path}?${new URLSearchParams(Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1))).toString().replaceAll('%2C', ',')}`
/** Requests at the same time. */
const AT_ONCE = 6

async function ask<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE_URL + path, {
    method: body ? 'POST' : 'GET',
    headers: HEADERS,
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  })
  // A block page has status 203 and is not JSON.
  const isJson = res.headers.get('content-type')?.includes('json')
  if (!res.ok || !isJson) {
    // The start of the answer says why.
    const why = isJson ? (await res.text()).slice(0, 300) : 'not JSON'
    throw new Error(`1xBet answered ${path.split('?')[0]} with ${res.status}: ${why}`)
  }
  return (await res.json()) as T
}

/** The bets on a match. 1xBet sends only the first 250 of them, so there are shorter lists for some kinds. */
const getMarkets = (game: number, marketType = '1') =>
  ask<XbetMarkets>(address('/main-line-feed/v3/gameEvents', { ...SITE, countEvents: '250', gameId: String(game), marketType }))

/** 1xBet's numbers of its lists: all bets, totals and handicaps. */
function listsFor({ type }: XbetBet): string[] {
  if (type === 9 || type === 10) return ['1', '3']
  return type === 7 || type === 8 ? ['1', '4'] : ['1']
}

const getCoupon = (code: string) => ask<XbetAnswer>('/LiveBet/Open/GetCoupon', { Guid: code, Lng: 'en', partner: 1 })

/** The games of a code, or null if 1xBet does not know it. */
export async function loadXbet(code: string): Promise<{ legs: Leg[]; leftOut: LeftOut[] } | null> {
  const [answer, matches] = await Promise.all([getCoupon(code), pawaMatches()])
  // A code gives a number for a half or the corners, without saying which it is. The match does.
  const parts = new Map<number, Part>()
  const inside = (answer.Value?.Events ?? []).filter((e) => e.MainGameId && e.MainGameId !== e.GameId)
  const mains = [...new Set(inside.map((e) => e.MainGameId!))]
  for (let i = 0; i < mains.length; i += AT_ONCE) {
    await Promise.all(
      mains.slice(i, i + AT_ONCE).map(async (main) => {
        const markets = await getMarkets(main).catch((error) => console.error('[1xbet]', error))
        for (const { GameId } of inside) {
          const part = markets && partIn(markets, GameId)
          if (part) parts.set(GameId, part)
        }
      }),
    )
  }
  return readXbet(answer, matches, parts)
}

type Games = NonNullable<XbetSearch[number]['games']>

/** 1xBet's list of coming matches, as one answer for football. Empty if it cannot be had. */
async function comingGames(): Promise<XbetSearch> {
  // The website asks for 40. A longer list saves searching, if 1xBet gives it.
  for (const count of ['1000', '40']) {
    const path = address('/main-line-feed/v3/games1x2', { ...SITE, count, country: '48', selectedMs: '1.1,2.1,10.1' })
    try {
      const games = await ask<Array<Games[number] & { sport?: { id: number } }>>(path)
      return [{ sport: { id: 1 }, games: games.filter((g) => g.sport?.id === 1) }]
    } catch (error) {
      console.error('[1xbet]', error)
    }
  }
  return []
}

/** 1xBet's number of a match: from the list, or else by searching for a team. */
async function findGame(leg: Leg, coming: XbetSearch): Promise<number | null> {
  const listed = findXbetGame(leg, coming)
  if (listed) return listed
  for (const text of searchTexts(leg)) {
    const path = address('/main-line-feed/v3/search', { ...SITE, count: '50', country: '48', text })
    const game = findXbetGame(leg, await ask<XbetSearch>(path))
    if (game) return game
  }
  return null
}

interface Found {
  leg: Leg
  /** The number of the match, and the number to bet on. */
  match: number
  game: number
  bet: XbetBet
  odds: number
}

/** Looks up one game, or says why it cannot be in the code. */
async function lookUp(leg: Leg, coming: XbetSearch): Promise<Found | LeftOut> {
  const bet = leg.isFootball ? xbetBet(leg) : null
  if (!bet) return { leg, reason: leg.isFootball ? 'this kind of bet cannot be converted yet' : 'only football can be converted' }
  let match: number | null
  try {
    match = await findGame(leg, coming)
  } catch (error) {
    console.error('[1xbet]', error)
    return { leg, reason: 'could not search for this match at 1xBet' }
  }
  if (!match) return { leg, reason: 'match not found at 1xBet' }
  for (const list of listsFor(bet)) {
    const price = xbetPrice(await getMarkets(match, list), bet, match)
    if (price) return { leg, match, bet, ...price }
  }
  return { leg, reason: 'bet not at 1xBet' }
}

/** Makes a code for these games. The ones 1xBet does not have are left out. */
export async function makeXbet(legs: Leg[]): Promise<{ code: string | null; legs: Leg[]; leftOut: LeftOut[] }> {
  const found: Found[] = []
  const leftOut: LeftOut[] = []
  const coming = await comingGames()
  for (let i = 0; i < legs.length; i += AT_ONCE) {
    for (const one of await Promise.all(legs.slice(i, i + AT_ONCE).map((leg) => lookUp(leg, coming)))) {
      if ('reason' in one) leftOut.push(one)
      else if (found.some((f) => f.match === one.match)) leftOut.push({ leg: one.leg, reason: 'several bets on one match cannot be converted' })
      else found.push(one)
    }
  }
  if (!found.length) return { code: null, legs: [], leftOut }

  const made = await ask<{ Success?: boolean; Value?: string; Error?: string }>('/LiveBet/Open/SaveCoupon', {
    Events: found.map(({ game, bet, odds }) => ({
      GameId: game,
      Type: bet.type,
      Coef: odds,
      Param: bet.param,
      PV: null,
      PlayerId: 0,
      // A match that has not started.
      Kind: 3,
      InstrumentId: 0,
      Seconds: 0,
      Price: 0,
      Expired: 0,
      PlayersDuel: { Team1Ids: null, Team2Ids: null },
    })),
    Vid: 1,
    partner: 1,
    Lng: 'en',
    Summ: 20,
    UserId: 0,
    CheckCf: 1,
    notWait: true,
  })
  if (!made.Success || !made.Value) throw new Error(`1xBet did not make a code: ${made.Error || 'no reason given'}`)

  // 1xBet could leave out a game without saying so.
  const events = (await getCoupon(made.Value)).Value?.Events ?? []
  const isIn = ({ game, bet }: Found) => events.some((e) => e.GameId === game && e.Type === bet.type && (e.Param ?? 0) === bet.param)
  const inCode = found.filter(isIn)
  return {
    code: inCode.length ? made.Value : null,
    legs: inCode.map(({ leg, odds }) => ({ ...leg, odds })),
    leftOut: [...leftOut, ...found.filter((f) => !isIn(f)).map(({ leg }) => ({ leg, reason: 'not at 1xBet' }))],
  }
}

/** Temporary: shows which addresses 1xBet accepts from our server. The addresses are fixed. */
export async function probeXbet() {
  const list = 'count=40&country=48&fcountry=48&gr=576&grMode=4&lng=en&ref=1&selectedMs=1.1,2.1,10.1'
  const search = 'count=50&country=48&fcountry=48&gr=576&grMode=4&lng=en&ref=1&text=Bristol+City'
  const paths = {
    'list, as the browser': `games1x2?cfView=3&${list}`,
    'search, as the browser': `search?cfView=3&${search}`,
    'search, without grMode': `search?cfView=3&${search.replace('&grMode=4', '')}`,
    'search, without country': `search?cfView=3&${search.replace('&country=48&fcountry=48', '')}`,
    'search, only the text': 'search?lng=en&text=Bristol+City',
    'top list, as the browser': 'topgames1x2?cfView=3&count=10&country=48&fcountry=48&gr=576&lng=en&ref=1',
    'live search, as the browser': `../../main-live-feed/v3/search?cfView=3&${search}`,
  }
  const results: Record<string, string> = {}
  for (const [name, path] of Object.entries(paths)) {
    try {
      const res = await fetch(`${BASE_URL}/main-line-feed/v3/${path}`, { headers: HEADERS, cache: 'no-store', signal: AbortSignal.timeout(8000) })
      results[name] = `${res.status} ${(await res.text()).slice(0, 200)}`
    } catch (error) {
      results[name] = String(error)
    }
  }
  return { region: process.env.VERCEL_REGION ?? 'unknown', results }
}
