// Reads what Bet9ja answers, and translates bets. The requests are in lib/bet9ja-api.ts. Bet9ja numbers its matches in
// its own way, so a game is paired with a match of betPawa by team names and kick-off time, and takes the Sportradar
// number from there. This file has no network code, so it can be tested on its own.

import type { LeftOut, Leg } from './convert.ts'
import { knownMatch, pickGame, type KnownMatch } from './xbet.ts'

export const BET9JA_VERSION = '1.335.2.253'
export const couponUrl = (code: string) =>
  `https://coupon.bet9ja.com/desktop/feapi/CouponAjax/GetBookABetCouponV2?${new URLSearchParams({ couponCode: code, v_cache_version: BET9JA_VERSION })}`

type LineKind = 'none' | 'total' | 'asian' | 'europe'
interface Market {
  /** Bet9ja's name for this kind of bet, such as "S_OU". */
  group: string
  name: string
  line: LineKind
  /** Sportradar's outcome, and Bet9ja's sign with the name we show. */
  signs: Record<string, [sign: string, shown: string]>
}

const market = (group: string, name: string, line: LineKind, signs: Market['signs']): Market => ({ group, name, line, signs })
const result = (ends = ''): Market['signs'] => ({ '1': [`1${ends}`, 'Home'], '2': [`X${ends}`, 'Draw'], '3': [`2${ends}`, 'Away'] })
const europe = (ends = ''): Market['signs'] => ({ '1711': [`1${ends}`, 'Home'], '1712': [`X${ends}`, 'Draw'], '1713': [`2${ends}`, 'Away'] })
const double: Market['signs'] = { '9': ['1X', 'Home or draw'], '10': ['12', 'Home or away'], '11': ['X2', 'Draw or away'] }
const noBet: Market['signs'] = { '4': ['1', 'Home'], '5': ['2', 'Away'] }
const asian: Market['signs'] = { '1714': ['1', 'Home'], '1715': ['2', 'Away'] }
const btts: Market['signs'] = { '74': ['Y', 'Yes'], '76': ['N', 'No'] }
const overUnder = (over: string, under: string): Market['signs'] => ({ '12': [over, 'Over'], '13': [under, 'Under'] })

/**
 * Sportradar's bet numbers as Bet9ja writes them. Which side a handicap belongs to was checked with Bet9ja's odds for
 * Rayo Vallecano - Atl. Madrid: a line is always the home team's.
 */
const MARKETS: Record<string, Market> = {
  '1': market('S_1X2', '1X2', 'none', result()),
  '10': market('S_DC', 'Double Chance', 'none', double),
  '11': market('S_DNB', 'Draw No Bet', 'none', noBet),
  '14': market('S_1X2HND', 'Handicap', 'europe', europe('H')),
  '16': market('S_AH', 'Asian Handicap', 'asian', asian),
  '18': market('S_OU', 'Over/Under', 'total', overUnder('O', 'U')),
  '19': market('S_HAOU', 'Home team Over/Under', 'total', overUnder('OH', 'UH')),
  '20': market('S_HAOU', 'Away team Over/Under', 'total', overUnder('OA', 'UA')),
  '29': market('S_GGNG', 'Goal/No Goal', 'none', btts),
  '60': market('S_1X21T', '1st Half - 1X2', 'none', result()),
  '63': market('S_DC1T', '1st Half - Double Chance', 'none', double),
  '64': market('S_DNB1T', '1st Half - Draw No Bet', 'none', noBet),
  '65': market('S_1X2HNDHT', '1st Half - Handicap', 'europe', europe()),
  '68': market('S_OU1T', '1st Half - Over/Under', 'total', overUnder('O', 'U')),
  '69': market('S_HA1HOU', '1st Half - Home team Over/Under', 'total', overUnder('HO', 'HU')),
  '70': market('S_HA1HOU', '1st Half - Away team Over/Under', 'total', overUnder('AO', 'AU')),
  '75': market('S_GGNG1T', '1st Half - Goal/No Goal', 'none', btts),
  '83': market('S_1X22T', '2nd Half - 1X2', 'none', result()),
  '85': market('S_DC2T', '2nd Half - Double Chance', 'none', double),
  '86': market('S_DNB2T', '2nd Half - Draw No Bet', 'none', noBet),
  '87': market('S_1X2HND2TN', '2nd Half - Handicap', 'europe', europe()),
  '90': market('S_OU2T', '2nd Half - Over/Under', 'total', overUnder('O', 'U')),
  '91': market('S_HA2HOU', '2nd Half - Home team Over/Under', 'total', overUnder('HO', 'HU')),
  '92': market('S_HA2HOU', '2nd Half - Away team Over/Under', 'total', overUnder('AO', 'AU')),
  '95': market('S_GGNG2T', '2nd Half - Goal/No Goal', 'none', btts),
  '162': market('S_TEAMCORNER', 'Corners - 1X2', 'none', result()),
  '166': market('S_OUCORNERS', 'Corners - Over/Under', 'total', overUnder('O', 'U')),
  '167': market('S_CORNERSHOMEOU', 'Corners - Home team Over/Under', 'total', overUnder('HCO', 'HCU')),
  '168': market('S_CORNERSAWAYOU', 'Corners - Away team Over/Under', 'total', overUnder('ACO', 'ACU')),
  '173': market('S_TEAMCORNER1T', '1st Half Corners - 1X2', 'none', result()),
  '177': market('S_C1HTOU', '1st Half Corners - Over/Under', 'total', overUnder('O', 'U')),
}

/** Lines such as 2.25 are not converted. */
const isHalf = (line: number) => Number.isInteger(line * 2)

export interface Bet9jaBet {
  /** Bet9ja's name of the bet, such as "S_OU@2.5_O". */
  sid: string
  /** The name of the market, the outcome and the line, as the website sends them. */
  market: string
  sign: string
  hnd: string
}

/** The bet of a game as Bet9ja writes it, or null if it cannot be converted. */
export function bet9jaBet({ market: number, line, outcome }: Pick<Leg, 'market' | 'line' | 'outcome'>): Bet9jaBet | null {
  const known = MARKETS[number]
  const found = known?.signs[outcome]
  if (!found) return null
  const [sign, shown] = found
  let at: number | null = null
  if (known.line === 'none') {
    if (line !== '') return null
  } else if (known.line === 'europe') {
    // "hcp=0:1" gives the away team a goal. Bet9ja writes that as -1.
    const goals = line.match(/^hcp=(\d+):(\d+)$/)
    if (!goals) return null
    at = Number(goals[1]) - Number(goals[2])
  } else {
    const written = line.match(known.line === 'asian' ? /^hcp=(-?\d+(?:\.\d+)?)$/ : /^total=(\d+(?:\.\d+)?)$/)?.[1]
    if (written === undefined || !isHalf(Number(written))) return null
    at = Number(written) || 0
  }
  return {
    sid: `${known.group}${at === null ? '' : `@${at}`}_${sign}`,
    market: known.name,
    sign: known.line === 'total' ? `${shown} ` : sign,
    hnd: at === null ? '' : String(at),
  }
}

/** A bet of Bet9ja as Sportradar writes it, or null if it is not known. */
export function readSid(sid: string): Pick<Leg, 'market' | 'line' | 'outcome' | 'bet'> | null {
  const parts = sid.match(/^(.+?)(?:@(-?\d+(?:\.\d+)?))?_([^_@]+)$/)
  if (!parts) return null
  const [, group, at, sign] = parts
  for (const [number, known] of Object.entries(MARKETS)) {
    if (known.group !== group || (known.line === 'none') !== (at === undefined)) continue
    const found = Object.entries(known.signs).find(([, [s]]) => s === sign)
    if (!found) continue
    const [outcome, [, shown]] = found
    const bet = `${known.name}: ${shown}`
    if (at === undefined) return { market: number, outcome, line: '', bet }
    const param = Number(at)
    if (known.line === 'total') return isHalf(param) ? { market: number, outcome, line: `total=${param}`, bet: `${bet} ${param}` } : null
    if (known.line === 'europe') {
      if (!Number.isInteger(param)) return null
      const goals = `${Math.max(param, 0)}:${Math.max(-param, 0)}`
      return { market: number, outcome, line: `hcp=${goals}`, bet: `${bet} (${goals})` }
    }
    const own = (outcome === '1715' ? -param : param) || 0
    return isHalf(param) ? { market: number, outcome, line: `hcp=${param || 0}`, bet: `${bet} ${own > 0 ? '+' : ''}${own}` } : null
  }
  return null
}

// ─── Matches ──────────────────────────────────────────────────────────────────

const teamsOf = (name: string): [string, string] => {
  const [home, ...away] = name.split(' - ')
  return [home, away.join(' - ')]
}

export type Bet9jaSearchGame = { ID: number; DS: string; STARTDATEUTC: string } & Partial<Bet9jaPick['event']>

export interface Bet9jaSearch {
  D?: { S?: Record<string, { E?: Bet9jaSearchGame[] }> }
}

/** Bet9ja's number of the leg's match in what its search answers, or null. Real football only. */
export function findBet9jaGame(leg: Leg, answers: Bet9jaSearch[], oneTeam = false): number | null {
  const games = answers.flatMap((answer) => answer.D?.S?.['1']?.E ?? []).map((e) => {
    const [home_team, away_team] = teamsOf(e.DS)
    return { id: e.ID, home_team, away_team, kickoff: e.STARTDATEUTC }
  })
  return pickGame(leg, games, oneTeam)
}

/** One match with all its bets. */
export interface Bet9jaEvent {
  R?: string
  D?: { ID: number; C: string; DS: string; GN: string; SG: string; O?: Record<string, string> }
}

/** The odds as Bet9ja writes them, or null if it does not have this bet now. */
export const bet9jaPrice = (event: Bet9jaEvent, { sid }: Bet9jaBet): string | null => {
  const odds = event.D?.O?.[sid]
  return Number(odds) > 1 ? odds! : null
}

// ─── Codes ────────────────────────────────────────────────────────────────────

export interface Bet9jaAnswer {
  R?: string
  D?: {
    O?: Record<string, { E_ID: number; E_NAME: string; V: string; STARTDATEUTC: string; SPORT_ID: number; M_NAME?: string; SGN?: string }>
  }
}

/** Which bet a name such as "887404657$S_1X2_1" stands for. */
const sidOf = (key: string) => key.slice(key.indexOf('$') + 1)

/** The games of a code, or null if Bet9ja does not know it. */
export function readBet9ja(answer: Bet9jaAnswer, matches: KnownMatch[]): { legs: Leg[]; leftOut: LeftOut[] } | null {
  const games = Object.entries(answer.R === 'OK' ? (answer.D?.O ?? {}) : {})
  if (!games.length) return null
  const legs: Leg[] = []
  const leftOut: LeftOut[] = []
  for (const [key, game] of games) {
    const [home_team, away_team] = teamsOf(game.E_NAME)
    const kickoff = Date.parse(game.STARTDATEUTC)
    const bet = readSid(sidOf(key))
    const leg: Leg = {
      match: knownMatch({ home_team, away_team, kickoff: game.STARTDATEUTC }, matches),
      market: bet?.market ?? '',
      line: bet?.line ?? '',
      outcome: bet?.outcome ?? '',
      isFootball: game.SPORT_ID === 1,
      kickoff,
      teams: `${home_team} vs ${away_team}`,
      bet: bet?.bet ?? ([game.M_NAME, game.SGN].filter(Boolean).join(': ') || 'Bet'),
      odds: Number(game.V) || null,
    }
    if (!leg.isFootball) leftOut.push({ leg, reason: 'only football can be converted' })
    else if (!bet) leftOut.push({ leg, reason: 'this kind of bet cannot be converted yet' })
    else if (kickoff <= Date.now()) leftOut.push({ leg, reason: 'already started' })
    else if (!leg.match) leftOut.push({ leg, reason: 'could not be sure which match this is' })
    else legs.push(leg)
  }
  return { legs, leftOut }
}

/** One game that goes into a new code. */
export interface Bet9jaPick {
  event: NonNullable<Bet9jaEvent['D']>
  bet: Bet9jaBet
  odds: string
}

const keyOfPick = ({ event, bet }: Bet9jaPick) => `${event.ID}$${bet.sid}`

/** The slip as the website sends it when it books one: all games in one multiple, without a stake. */
export function bet9jaSlip(picks: Bet9jaPick[]) {
  const total = picks.reduce((all, p) => all * Number(p.odds), 1)
  return {
    BETS: [{
      BSTYPE: 0, TAB: 0, NUMLINES: picks.length, COMB: 1, TYPE: picks.length, STAKE: 0, POTWINMIN: 0, POTWINMAX: 0,
      BONUSMIN: 0, BONUSMAX: 0, ODDMIN: total, ODDMAX: total,
      ODDS: Object.fromEntries(picks.map((p) => [keyOfPick(p), p.odds])),
      FIXED: {},
    }],
    EVS: Object.fromEntries(picks.map((p) => [keyOfPick(p), {
      id: keyOfPick(p),
      eventId: p.event.ID,
      eventCode: p.event.C,
      eventName: teamsOf(p.event.DS).join(' v '),
      market: p.bet.market,
      sid: p.bet.sid,
      sign: p.bet.sign,
      GN: p.event.GN,
      leagueName: p.event.GN,
      SG: p.event.SG,
      startdate: null,
      oddValue: p.odds,
      hnd: p.bet.hnd,
      sportName: 'Soccer',
    }])),
    IMPERSONIZE: 0,
  }
}

/** Which of the picks a code holds. */
export function inBet9jaCode(answer: Bet9jaAnswer | string[], picks: Bet9jaPick[]): Set<Bet9jaPick> {
  const keys = new Set(Array.isArray(answer) ? answer : Object.keys(answer.D?.O ?? {}))
  return new Set(picks.filter((p) => keys.has(keyOfPick(p))))
}
