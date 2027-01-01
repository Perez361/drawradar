// Reads what 1xBet answers, and translates bets. The requests are in lib/xbet-api.ts. 1xBet numbers its matches in its own way, so a game is paired with a match of
// betPawa by team names and kick-off time, and takes the Sportradar number from there. This file has no
// network code, so it can be tested on its own.

import type { LeftOut, Leg } from './convert.ts'
import { ALSO, closestSpelling, haveSameTeams, isSameMatch, markOf, type Teams } from './team-names.ts'

export interface XbetAnswer {
  Success?: boolean
  Value?: {
    Events?: Array<{
      SportId: number
      GameId: number
      /** Corners and halves are games of their own, inside this one. */
      MainGameId?: number
      Type: number
      Param?: number
      Coef: number
      Start: number
      Opp1?: string
      Opp2?: string
      Opp1Eng?: string
      Opp2Eng?: string
      MarketName?: string
      GroupName?: string
      PeriodName?: string
      GameType?: string
    }>
  } | null
}

/** A match with its Sportradar number. */
export interface KnownMatch {
  match: string
  home_team: string
  away_team: string
  kickoff: string
}

/** 1xBet gives each half, and the corners, a number of its own inside a match. The bet types repeat there. */
export type Part = 'match' | '1st half' | '2nd half' | 'corners' | '1st half corners'
type Kind = 'result' | 'double' | 'noBet' | 'handicap' | 'total' | 'home' | 'away' | 'btts'

/** Which part of the match, and which kind of bet, each of Sportradar's bet numbers is. */
const MARKETS: Record<string, [Part, Kind]> = {
  '1': ['match', 'result'], '10': ['match', 'double'], '11': ['match', 'noBet'], '16': ['match', 'handicap'],
  '18': ['match', 'total'], '19': ['match', 'home'], '20': ['match', 'away'], '29': ['match', 'btts'],
  '60': ['1st half', 'result'], '63': ['1st half', 'double'], '64': ['1st half', 'noBet'], '66': ['1st half', 'handicap'],
  '68': ['1st half', 'total'], '69': ['1st half', 'home'], '70': ['1st half', 'away'], '75': ['1st half', 'btts'],
  '83': ['2nd half', 'result'], '85': ['2nd half', 'double'], '86': ['2nd half', 'noBet'], '88': ['2nd half', 'handicap'],
  '90': ['2nd half', 'total'], '91': ['2nd half', 'home'], '92': ['2nd half', 'away'], '95': ['2nd half', 'btts'],
  '162': ['corners', 'result'], '165': ['corners', 'handicap'], '166': ['corners', 'total'], '167': ['corners', 'home'],
  '168': ['corners', 'away'],
  '173': ['1st half corners', 'result'], '176': ['1st half corners', 'handicap'], '177': ['1st half corners', 'total'],
  '178': ['1st half corners', 'home'], '179': ['1st half corners', 'away'],
}

/** Sportradar's outcome, 1xBet's type, and a name. It was checked with 1xBet's odds for Arsenal - Ipswich. */
const TYPES: Record<Exclude<Kind, 'noBet'>, Array<[outcome: string, type: number, name: string]>> = {
  result: [['1', 1, '1X2: Home'], ['2', 2, '1X2: Draw'], ['3', 3, '1X2: Away']],
  double: [['9', 4, 'Double chance: Home or draw'], ['10', 5, 'Double chance: Home or away'], ['11', 6, 'Double chance: Draw or away']],
  handicap: [['1714', 7, 'Handicap: Home'], ['1715', 8, 'Handicap: Away']],
  total: [['12', 9, 'Over/under: Over'], ['13', 10, 'Over/under: Under']],
  home: [['12', 11, 'Home team: Over'], ['13', 12, 'Home team: Under']],
  away: [['12', 13, 'Away team: Over'], ['13', 14, 'Away team: Under']],
  btts: [['74', 180, 'Both teams to score: Yes'], ['76', 181, 'Both teams to score: No']],
}
/** 1xBet has no "draw no bet" of its own. It is the same as a handicap of 0. */
const NO_BET: Array<[outcome: string, type: number, name: string]> = [['4', 7, 'Draw no bet: Home'], ['5', 8, 'Draw no bet: Away']]

const isHalf = (line: number) => Number.isInteger(line * 2)
const titled = (part: Part, name: string) => (part === 'match' ? name : `${part[0].toUpperCase()}${part.slice(1)} - ${name}`)

/** A bet of 1xBet as Sportradar writes it, or null if it is not known. */
export function readBet(type: number, param = 0, part: Part = 'match'): Pick<Leg, 'market' | 'line' | 'outcome' | 'bet'> | null {
  // Lines such as 2.25 are not converted.
  if (!isHalf(param)) return null
  // A handicap of 0 is "draw no bet", where Sportradar has that for this part of the match.
  const noBet = param === 0 ? NO_BET.find(([, t]) => t === type) : undefined
  const marketOf = (kind: Kind) => Object.keys(MARKETS).find((m) => MARKETS[m][0] === part && MARKETS[m][1] === kind)
  if (noBet && marketOf('noBet')) return { market: marketOf('noBet')!, outcome: noBet[0], line: '', bet: titled(part, noBet[2]) }

  for (const [kind, list] of Object.entries(TYPES) as Array<[Exclude<Kind, 'noBet'>, Array<[string, number, string]>]>) {
    const found = list.find(([, t]) => t === type)
    const market = found && marketOf(kind)
    if (!found || !market) continue
    const [outcome, , name] = found
    const bet = titled(part, name)
    if (kind === 'result' || kind === 'double' || kind === 'btts') return param === 0 ? { market, outcome, line: '', bet } : null
    if (kind !== 'handicap') return { market, outcome, line: `total=${param}`, bet: `${bet} ${param}` }
    // Sportradar always writes the handicap of the home team.
    return { market, outcome, line: `hcp=${(outcome === '1714' ? param : -param) || 0}`, bet: `${bet} ${param > 0 ? '+' : ''}${param}` }
  }
  return null
}

export interface XbetBet {
  part: Part
  type: number
  param: number
}

/** The bet of a game in 1xBet's numbers, or null if it cannot be converted. */
export function xbetBet({ market, line, outcome }: Pick<Leg, 'market' | 'line' | 'outcome'>): XbetBet | null {
  const [part, kind] = MARKETS[market] ?? []
  if (!part || !kind) return null
  const type = (kind === 'noBet' ? NO_BET : TYPES[kind]).find(([o]) => o === outcome)?.[1]
  if (type === undefined) return null
  if (kind === 'result' || kind === 'double' || kind === 'btts' || kind === 'noBet') return line === '' ? { part, type, param: 0 } : null
  const written = line.match(kind === 'handicap' ? /^hcp=(-?\d+(?:\.\d+)?)$/ : /^total=(\d+(?:\.\d+)?)$/)?.[1]
  if (written === undefined) return null
  const param = Number(written) * (kind === 'handicap' && outcome === '1715' ? -1 : 1) || 0
  return isHalf(param) ? { part, type, param } : null
}

// ─── Matches ──────────────────────────────────────────────────────────────────

/**
 * Team names without brackets around "(Women)" or "(U19)", which would hide that it is another team. 1xBet also
 * adds the city to some clubs, as in "Al-Hilal Riyadh". The club "Al Riyadh" keeps its name.
 */
const openMarks = (name: string) =>
  name.replace(/\((w|women|u-?\d\d|ii|b|reserves?)\)/gi, ' $1').replace(/\b(al[- ](?!riyadh\b)[a-z]+) riyadh\b/i, '$1')
const withMarks = <T extends { home_team: string; away_team: string }>(match: T): T => ({
  ...match,
  home_team: openMarks(match.home_team),
  away_team: openMarks(match.away_team),
})

const FIVE_MINUTES = 5 * 60_000

/**
 * The one match with a team of this name, on the same side and at the same time, or null. A team cannot play two
 * matches at once, so this finds a match when the other team is spelt in another way. Both teams still have to
 * be of the same kind: not the women or the under 19s of one of them.
 */
function byOneTeam<T extends Teams & { kickoff: string }>(wanted: Teams & { kickoff: string }, list: T[]): T[] {
  const isTeam = (a: string, b: string) => haveSameTeams({ home_team: a, away_team: a }, { home_team: b, away_team: b })
  const a = withMarks(wanted)
  return list.filter((match) => {
    const b = withMarks(match)
    return (
      Math.abs(Date.parse(a.kickoff) - Date.parse(b.kickoff)) <= FIVE_MINUTES &&
      markOf(a.home_team) === markOf(b.home_team) &&
      markOf(a.away_team) === markOf(b.away_team) &&
      (isTeam(a.home_team, b.home_team) || isTeam(a.away_team, b.away_team))
    )
  })
}

/** What 1xBet's search answers: games for every sport. */
export type XbetSearch = Array<{
  sport?: { id: number }
  games?: Array<{
    id: number
    mainGameId?: number
    startTs: number
    gameTypeName?: string
    periodName?: string
    opponent1?: { fullName?: string }
    opponent2?: { fullName?: string }
  }>
}>

/** A game as a bookmaker lists it, under its own number. */
export interface ListedGame extends Teams {
  id: number
  kickoff: string
}

/** The number of the leg's match in such a list, or null when it is not there or not certain. */
export function pickGame(leg: Leg, games: ListedGame[], oneTeam = false): number | null {
  const [home_team, away_team = ''] = leg.teams.split(' vs ')
  const wanted = { home_team, away_team, kickoff: new Date(leg.kickoff).toISOString() }
  const found = oneTeam ? byOneTeam(wanted, games) : games.filter((g) => isSameMatch(withMarks(wanted), withMarks(g)))
  // Only once every search has been made, for the same reason as one team's name.
  if (oneTeam && !found.length) {
    const closest = closestSpelling(withMarks(wanted), games.map(withMarks))
    return closest?.id ?? null
  }
  const ids = new Set(found.map((g) => g.id))
  return ids.size === 1 ? found[0].id : null
}

/** The Sportradar number of a game that another bookmaker names, or "" when it is not certain. */
export function knownMatch(game: Teams & { kickoff: string }, matches: KnownMatch[]): string {
  const wanted = withMarks(game)
  const sure = matches.filter((m) => isSameMatch(wanted, withMarks(m)))
  const found = sure.length ? sure : byOneTeam(wanted, matches)
  if (found.length) return found.length === 1 ? found[0].match : ''
  return closestSpelling(wanted, matches.map(withMarks))?.match ?? ''
}

/**
 * The number of a match in the search results, or null when it is not there or not certain. Real football only.
 * With \`oneTeam\`, one team's name and the time are enough. Only use that once every search has been made,
 * because a list that is not complete can hold another club of the same name and not the right one.
 */
export function findXbetGame(leg: Leg, answer: XbetSearch, oneTeam = false): number | null {
  const games = (Array.isArray(answer) ? answer : [])
    .filter((s) => s.sport?.id === 1)
    .flatMap((s) => s.games ?? [])
    .filter((g) => (g.mainGameId ?? g.id) === g.id && !g.gameTypeName && !g.periodName)
    .map((g) => ({
      id: g.id,
      home_team: g.opponent1?.fullName ?? '',
      away_team: g.opponent2?.fullName ?? '',
      kickoff: new Date(g.startTs * 1000).toISOString(),
    }))
  return pickGame(leg, games, oneTeam)
}

/** What to search for, the best first. 1xBet can leave out "FC", or write a part of a name in another way. */
export function searchTexts(leg: Leg): string[] {
  const names = leg.teams.split(' vs ').map((name) =>
    name.replace(/\(.*?\)/g, ' ').replace(/\b(a?fc|cf|sc|ac|w|women|u-?\d\d)\b/gi, ' ').replace(/\s+/g, ' ').trim(),
  )
  const longest = names.map((name) => name.split(/[\s-]+/).sort((a, b) => b.length - a.length)[0])
  // The other way to write a word, such as "wolverhampton" for "Wolves".
  const otherWords = names.flatMap((name) => name.toLowerCase().split(/[\s-]+/)).flatMap((word) => ALSO[word] ?? [])
  return [...new Set([...names, ...longest, ...otherWords])].filter((text) => text.length > 2)
}

interface Groups {
  eventGroups?: Array<{ events: Array<Array<{ type: number; parameter?: number; cf: number; blocked?: boolean }>> }>
}

/** The bets on one match, with those on its halves and corners. */
export interface XbetMarkets extends Groups {
  subGamesForMainGame?: Array<Groups & { id: number; period?: number; gameTypeId?: number }>
}

/** 1xBet's kind of game for corners. */
const CORNERS = 2
const PARTS: Record<string, Part> = { '0/1': '1st half', '0/2': '2nd half', '2/0': 'corners', '2/1': '1st half corners' }
const partOf = (game: { period?: number; gameTypeId?: number }) => PARTS[`${game.gameTypeId ?? 0}/${game.period ?? 0}`]

/** Which part of the match a number inside it stands for, or undefined. */
export const partIn = (markets: XbetMarkets, game: number): Part | undefined => {
  const found = markets.subGamesForMainGame?.find((g) => g.id === game)
  return found && (found.gameTypeId === undefined || found.gameTypeId === CORNERS) ? partOf(found) : undefined
}

/**
 * The number to bet on and the odds, or null if 1xBet does not have this bet now. \`main\` is the number of the
 * match, and the answer has another number for a half or the corners.
 */
export function xbetPrice(markets: XbetMarkets, bet: XbetBet, main: number): { game: number; odds: number } | null {
  const inside = bet.part === 'match' ? undefined : markets.subGamesForMainGame?.find((g) => partIn(markets, g.id) === bet.part)
  const odds = (bet.part === 'match' ? markets : inside)?.eventGroups
    ?.flatMap((group) => group.events.flat())
    .find((e) => e.type === bet.type && (e.parameter ?? 0) === bet.param && !e.blocked)?.cf
  return odds ? { game: inside?.id ?? main, odds } : null
}

// ─── Codes ────────────────────────────────────────────────────────────────────

/** The games of a code, or null if 1xBet does not know it. */
export function readXbet(
  answer: XbetAnswer,
  matches: KnownMatch[],
  /** Which part of a match the numbers inside it stand for. */
  parts: Map<number, Part> = new Map(),
): { legs: Leg[]; leftOut: LeftOut[] } | null {
  const events = answer.Success ? answer.Value?.Events : null
  if (!events?.length) return null
  const legs: Leg[] = []
  const leftOut: LeftOut[] = []
  for (const event of events) {
    const home_team = event.Opp1Eng || event.Opp1 || ''
    const away_team = event.Opp2Eng || event.Opp2 || ''
    const kickoff = event.Start * 1000
    // "Home" can also mean the most corners, or the first half. Those have the same number as the whole match.
    const isInside = (event.MainGameId ?? event.GameId) !== event.GameId
    const part = isInside ? parts.get(event.GameId) : !event.PeriodName && !event.GameType ? 'match' : undefined
    const bet = part ? readBet(event.Type, event.Param, part) : null
    const match = knownMatch({ home_team, away_team, kickoff: new Date(kickoff).toISOString() }, matches)
    const leg: Leg = {
      match,
      market: bet?.market ?? '',
      line: bet?.line ?? '',
      outcome: bet?.outcome ?? '',
      isFootball: event.SportId === 1,
      kickoff,
      teams: `${home_team} vs ${away_team}`,
      bet: bet?.bet ?? ([event.PeriodName, event.GameType, event.GroupName, event.MarketName].filter(Boolean).join(' ') || 'Bet'),
      odds: event.Coef || null,
    }
    if (!leg.isFootball) leftOut.push({ leg, reason: 'only football can be converted' })
    else if (!bet) leftOut.push({ leg, reason: 'this kind of bet cannot be converted yet' })
    else if (kickoff <= Date.now()) leftOut.push({ leg, reason: 'already started' })
    else if (!match) leftOut.push({ leg, reason: 'could not be sure which match this is' })
    else legs.push(leg)
  }
  return { legs, leftOut }
}
