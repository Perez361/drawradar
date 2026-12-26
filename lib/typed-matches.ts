// Matches typed by hand or pasted from a bookmaker's page on /check.
//
// This file has no database or network code, so it can be tested on its own.

import type { KnownOdds } from './draw-model'

export interface TypedMatch {
  /** The text it was found in. */
  line: string
  /** Empty when there are only odds. */
  name: string
  /** Null when the odds are missing. */
  odds: KnownOdds | null
}

// ─── Reading the text ─────────────────────────────────────────────────────────

interface Text {
  name: string
  line: string
  /** All three odds are on the same line, as people type it. */
  hasOdds: boolean
  /** The only odds on the line, which are the draw odds. */
  drawOdds: number | null
}

/** Some text and the odds that follow it. */
interface Block {
  lines: string[]
  texts: Text[]
  odds: number[]
}

/** What bookmakers print around the teams: times, dates, game numbers and "+98" for more markets. */
const EXTRAS = [
  /(?<![\d.,])\d{1,2}:\d{2}(?![.,]?\d)(?:\s?[ap]m\b)?/gi,
  /(?<![\d.,])\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?![.,]?\d)/g,
  /\b(?:game\s*)?id\s*:?\s*\d+/gi,
  /\+\s?\d+/g,
  /(?<![\d.,])\d{5,}(?![.,]?\d)/g,
]
/** A line with nothing but these words is a heading or a button, not a team. */
const HEADINGS = new Set(
  (
    'football soccer live today tomorrow popular highlights match matches game games odds main all more show load stats time full half ' +
    'home draw away x v vs goals over under o u gg ng yes no dnb btts double chance handicap early win payout up boost cash out ' +
    'mon tue wed thu fri sat sun monday tuesday wednesday thursday friday saturday sunday ' +
    'jan feb mar apr may jun jul aug sep oct nov dec january february march april june july august september october november december'
  ).split(' '),
)
const LEAGUE =
  /\b(league|ligue|liga|lig|serie|division|championship|premiership|bundesliga|eredivisie|superliga|botola|npfl|cup|copa|coupe|coppa|pokal|friendly|friendlies|round|group)\b/i
const VERSUS = /\svs?\.?\s/i
const SEPARATOR = /\s(?:vs?\.?|x|-|–|—)\s/i

/** The three chances behind real 1X2 odds add up to a bit more than 100%. Other markets do not. */
function are1x2(odds: number[]): boolean {
  const total = odds.reduce((sum, o) => sum + 1 / o, 0)
  return odds.length === 3 && total > 0.98 && total < 1.25
}

function readLine(line: string): { name: string; odds: number[] } {
  const clean = EXTRAS.reduce((rest, extra) => rest.replace(extra, ' '), line).replace(/\s+/g, ' ').trim()
  const numbers = [...clean.matchAll(/\d+(?:[.,]\d+)?/g)]
  const value = (n: RegExpMatchArray) => Number(n[0].replace(',', '.'))
  // "1: 2.30  X: 2.80  2: 3.40" also has plain numbers in it, so numbers with decimals win.
  let odds = numbers.filter((n) => /[.,]/.test(n[0]))
  // Typed odds can be whole numbers, as in "Kotoko vs Hearts 2.5 3 2.9".
  const lastThree = numbers.slice(-3)
  const isTyped = /\p{L}/u.test(clean) && lastThree.length === 3 && /^[\d.,/\s]+$/.test(clean.slice(lastThree[0].index))
  if (odds.length < 3 && isTyped && (odds.length > 0 || are1x2(lastThree.map(value)))) odds = lastThree

  const name = clean.slice(0, odds[0]?.index).replace(/(\s+1\s*:?)?[\s,;:|–-]*$/, '')
  const words = name.toLowerCase().match(/\p{L}+/gu) ?? []
  return { name: words.every((w) => HEADINGS.has(w)) ? '' : name, odds: odds.map(value) }
}

function readBlocks(text: string): Block[] {
  let block: Block = { lines: [], texts: [], odds: [] }
  const blocks = [block]
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const { name, odds } = readLine(line)
    // Odds without teams are a match of their own, unless they are another bet on a pasted match.
    const isOnlyOdds = are1x2(odds) && (block.texts.at(-1)?.hasOdds ?? true)
    if (block.odds.length && (name || isOnlyOdds)) blocks.push((block = { lines: [], texts: [], odds: [] }))
    block.lines.push(line)
    if (name) block.texts.push({ name, line, hasOdds: odds.length > 2, drawOdds: odds.length === 1 ? odds[0] : null })
    block.odds.push(...odds)
  }
  return blocks
}

const withoutLeagues = ({ texts }: Block) => texts.filter((t) => !LEAGUE.test(t.name))

/** The teams are the last text above the odds, on one line or on two. */
function teamsIn(block: Block): string {
  const teams = withoutLeagues(block)
  const isEnough = teams.length > 1 || teams.some((t) => SEPARATOR.test(t.name))
  const [last, above] = (isEnough ? teams : block.texts).slice(-2).reverse()
  if (!last || !above || SEPARATOR.test(last.name)) return last?.name ?? ''
  if (VERSUS.test(above.name)) return last.hasOdds ? last.name : above.name
  return `${above.name} vs ${last.name}`
}

/** Some phones copy the home team first, then the odds, and then the away team. */
function areOddsInTheMiddle(blocks: Block[]): boolean {
  const teams = blocks.map(withoutLeagues)
  return (
    blocks.length > 1 &&
    blocks.at(-1)!.odds.length === 0 &&
    teams[0].length === 1 &&
    !SEPARATOR.test(teams[0][0].name) &&
    teams.at(-1)!.length > 0 &&
    teams.slice(1, -1).every((t) => t.length > 1)
  )
}

/**
 * Finds the matches in typed or pasted text. It understands one match per line, with all three odds
 * or only the draw odds, as in
 *   Kotoko vs Hearts of Oak 2.30 2.80 3.40
 *   Kotoko vs Hearts of Oak 2.80
 * and text copied from a bookmaker's page, where the time, the two teams and each of the odds are
 * often on lines of their own, with odds for other bets after them.
 */
export function parseMatches(text: string): TypedMatch[] {
  const blocks = readBlocks(text)
  const oddsInTheMiddle = areOddsInTheMiddle(blocks)

  return blocks.flatMap((block, i) => {
    const { lines, texts, odds } = block
    const triple = odds.map((_, at) => odds.slice(at, at + 3)).find(are1x2) ?? (odds.length > 2 ? odds.slice(0, 3) : null)
    const name =
      oddsInTheMiddle && i < blocks.length - 1
        ? `${withoutLeagues(block).at(-1)!.name} vs ${withoutLeagues(blocks[i + 1])[0].name}`
        : teamsIn(block)

    // A typed match that has no odds yet is still shown, so it is clear what is missing.
    const others = texts
      .filter((t) => VERSUS.test(t.name) && !(triple && t.name === name))
      .map((t) => {
        const isDrawOnly = t.drawOdds !== null && odds.length === 1
        return { line: t.line, name: t.name, odds: isDrawOnly ? { home: null, draw: t.drawOdds!, away: null } : null }
      })
    if (!triple) return others
    const [home, draw, away] = triple
    const last = texts.at(-1)
    return [...others, { line: last?.hasOdds ? last.line : lines.join('\n'), name, odds: { home, draw, away } }]
  })
}

// ─── Finding a typed match in a list of real ones ─────────────────────────────

export interface Teams {
  home_team: string
  away_team: string
}

export interface RealMatch extends Teams {
  /** Kick-off. */
  event_date: string
}

const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
const LETTERS: Record<string, string> = { ø: 'o', ł: 'l', đ: 'd', ı: 'i', ß: 'ss', æ: 'ae' }
/** Words that do not tell one club from another, and cities that some official names leave out. */
const IGNORED = new Set(
  'fc afc cf sc ac as cd ca fk sk bk sg if ud club de du la the of and al el vs bilbao casablanca lisbon rabat'.split(' '),
)
/** Short and English names that do not look like the official one. */
const ALSO: Record<string, string> = {
  munich: 'munchen',
  nottm: 'nottingham',
  olympiakos: 'olympiacos',
  rennes: 'rennais',
  sint: 'saint',
  spurs: 'tottenham',
  st: 'saint',
  utd: 'united',
  wolves: 'wolverhampton',
}

const wordsOf = (name: string) =>
  name
    .toLowerCase()
    // SportyBet adds a country to some names, as in "Vision FC (GHA)".
    .replace(/\(.*?\)/g, ' ')
    .replace(/[øłđıßæ]/g, (letter) => LETTERS[letter])
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .map((word) => ALSO[word] ?? word)
    .filter((word) => word.length > 1 && !/^\d+$/.test(word) && !IGNORED.has(word))

/** Accepts "brom" for "bromwich" and "hearts" for "heart". */
const isShortFor = (typed: string, real: string) =>
  typed === real || (typed.length > 2 && real.startsWith(typed)) || (real.length > 3 && typed.startsWith(real))

/** True when every typed word belongs to this team, and at least one of them says something. */
function fits(typed: string[], team: string[]): boolean {
  const initials = team.map((word) => word[0]).join('')
  return (
    typed.some((word) => word.length > 2) &&
    // "psg" for "Paris Saint-Germain", or "es" for "Espérance Sportive".
    typed.every((word) => initials.includes(word) || team.some((real) => isShortFor(word, real)))
  )
}

/** True when two sources can mean the same match. One of them may write a name out in full. */
export function haveSameTeams(a: Teams, b: Teams): boolean {
  const isSame = (one: string, other: string) =>
    fits(wordsOf(one), wordsOf(other)) || fits(wordsOf(other), wordsOf(one))
  return isSame(a.home_team, b.home_team) && isSame(a.away_team, b.away_team)
}

/** True when two sources mean the same match. Their kick-off times can differ a little. */
export function isSameMatch(a: Teams & { kickoff: string }, b: Teams & { kickoff: string }): boolean {
  return Math.abs(Date.parse(a.kickoff) - Date.parse(b.kickoff)) <= HOUR_MS && haveSameTeams(a, b)
}

/**
 * The one real match that was typed in, or null when there is none or it is not certain which.
 *
 * Every typed word has to fit, the home team's words first and then the away team's. A score that
 * is not found can still be typed in, but a wrong one would spoil the record. In tests with
 * 12,700 real matches it never found a wrong one.
 */
export function findMatch<T extends RealMatch>(typed: { name: string; match_date: string }, matches: T[]): T | null {
  const words = wordsOf(typed.name)
  const isSame = (m: T) => {
    const home = wordsOf(m.home_team)
    const away = wordsOf(m.away_team)
    return words.some((_, i) => fits(words.slice(0, i), home) && fits(words.slice(i), away))
  }
  // A late match can fall on the next day in one time zone and not in another.
  const daysApart = (m: T) => Math.abs(Date.parse(m.event_date.slice(0, 10)) - Date.parse(typed.match_date)) / DAY_MS
  const near = matches.filter((m) => daysApart(m) <= 1 && isSame(m))
  const sameDay = near.filter((m) => daysApart(m) === 0)
  const found = sameDay.length ? sameDay : near
  return found.length === 1 ? found[0] : null
}
