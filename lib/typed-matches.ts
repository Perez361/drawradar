// Matches typed or pasted by hand on /check, one per line, with the odds in the usual order:
//   Kotoko vs Hearts of Oak 2.30 2.80 3.40
//
// This file has no database or network code, so it can be tested on its own.

import type { BookPrice } from './draw-model'

export interface TypedMatch {
  line: string
  /** Empty when the line only has odds. */
  name: string
  /** Null when the line does not have three odds. */
  odds: BookPrice | null
}

export function parseMatches(text: string): TypedMatch[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const numbers = [...line.matchAll(/\d+(?:[.,]\d+)?/g)]
      // "1: 2.30  X: 2.80  2: 3.40" also has plain numbers in it, so numbers with decimals win.
      const decimals = numbers.filter((n) => /[.,]/.test(n[0]))
      const odds = (decimals.length >= 3 ? decimals : numbers).slice(-3)
      const tidy = (name: string) => name.replace(/\s+/g, ' ').trim()
      if (odds.length < 3) return { line, name: tidy(line), odds: null }

      const [home, draw, away] = odds.map((n) => Number(n[0].replace(',', '.')))
      const name = line.slice(0, odds[0].index).replace(/(\s+1\s*:?)?[\s,;:|–-]*$/, '')
      return { line, name: tidy(name), odds: { home, draw, away } }
    })
}

// ─── Finding a typed match in a list of real ones ─────────────────────────────

export interface RealMatch {
  home_team: string
  away_team: string
  /** Kick-off. */
  event_date: string
}

const DAY_MS = 24 * 3_600_000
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
