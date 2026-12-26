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
