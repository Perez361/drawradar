// Recognises the same match in two sources. Every source writes team names in its own way: "Union
// Touarga Sport" is "UTS Rabat" somewhere else.
//
// A match that is not recognised can still get its score another way, but a wrong score would spoil
// the record. So every rule here gives up when it is not certain. In a test with 2,970 results from 22
// days, 95% were recognised and none was mistaken for another match.
//
// This file has no database or network code, so it can be tested on its own.

export interface Teams {
  home_team: string
  away_team: string
}

export interface RealMatch extends Teams {
  kickoff: string
  country: string
}

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

// ─── Names ────────────────────────────────────────────────────────────────────

const LETTERS: Record<string, string> = { ø: 'o', ł: 'l', đ: 'd', ı: 'i', ß: 'ss', æ: 'ae' }
/** Words that do not tell one club from another, and cities that some official names leave out. */
const IGNORED = new Set(
  'fc afc cf sc ac as cd ca fk sk bk sg if ud club de du la the of and al el vs bilbao casablanca dkr lisbon rabat'.split(' '),
)
/** Short and English names that do not look like the official one. */
export const ALSO: Record<string, string> = {
  beograd: 'belgrade',
  bucuresti: 'bucharest',
  cologne: 'koln',
  kobenhavn: 'copenhagen',
  praha: 'prague',
  seville: 'sevilla',
  warszawa: 'warsaw',
  wien: 'vienna',
  giorgis: 'george',
  kedus: 'saint',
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

/** Names that many clubs share, in many countries. */
const SHARED = new Set(
  (
    'ahli ahly arabi hilal ittihad jazeera mouloudia nahda najma nasr nassr merrikh merreikh raja sahel salam shabab wahda wehda ' +
    'widad wydad academy city dinamo dynamo dynamos independiente lions nacional olympic olympique police racing rangers rovers ' +
    'sporting stade stars union united wanderers'
  ).split(' '),
)

const plain = (name: string) =>
  name
    .toLowerCase()
    // SportyBet adds a country to some names, as in "Vision FC (GHA)".
    .replace(/\(.*?\)/g, ' ')
    .replace(/[øłđıßæ]/g, (letter) => LETTERS[letter])
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')

const wordsOf = (name: string) =>
  plain(name)
    .split(/[^a-z0-9]+/)
    .map((word) => ALSO[word] ?? word)
    .filter((word) => word.length > 1 && !/^\d+$/.test(word) && !IGNORED.has(word))

/** What sets a club's other teams apart: "ii" for a B team, "u19" or "w". Empty for the first team. */
export function markOf(name: string): string {
  const mark = plain(name).match(/[\s/.-](b|c|ii|iii|2|3|u-?\d\d|w|women|reserves?)\s*$/)?.[1].replace('-', '') ?? ''
  if (/^(b|2|reserve)/.test(mark)) return 'ii'
  return mark === 'c' || mark === '3' ? 'iii' : mark === 'women' ? 'w' : mark
}
const haveSameMarks = (a: Teams, b: Teams) =>
  markOf(a.home_team) === markOf(b.home_team) && markOf(a.away_team) === markOf(b.away_team)

const initialsOf = (words: string[]) => words.map((word) => word[0]).join('')

// ─── The strict comparison: every word has to fit ─────────────────────────────

/** Accepts "brom" for "bromwich" and "hearts" for "heart". */
const isShortFor = (typed: string, real: string) =>
  typed === real || (typed.length > 2 && real.startsWith(typed)) || (real.length > 3 && typed.startsWith(real))

/** True when every typed word belongs to this team, and at least one of them says something. */
function fits(typed: string[], team: string[]): boolean {
  const initials = initialsOf(team)
  return (
    typed.some((word) => word.length > 2) &&
    // "psg" for "Paris Saint-Germain", or "es" for "Espérance Sportive".
    typed.every((word) => initials.includes(word) || team.some((real) => isShortFor(word, real)))
  )
}

/** True when two sources can mean the same teams. One of them may write a name out in full. */
export function haveSameTeams(a: Teams, b: Teams): boolean {
  const isSame = (one: string, other: string) =>
    fits(wordsOf(one), wordsOf(other)) || fits(wordsOf(other), wordsOf(one))
  return haveSameMarks(a, b) && isSame(a.home_team, b.home_team) && isSame(a.away_team, b.away_team)
}

const timeApart = (a: { kickoff: string }, b: { kickoff: string }) => Math.abs(Date.parse(a.kickoff) - Date.parse(b.kickoff))

/** True when two sources mean the same match. Their kick-off times can differ a little. */
export function isSameMatch(a: Teams & { kickoff: string }, b: Teams & { kickoff: string }): boolean {
  return timeApart(a, b) <= HOUR_MS && haveSameTeams(a, b)
}

// ─── The loose comparison: how much do two names look alike? ──────────────────

/** How many letters have to change to turn one word into the other. */
function changesBetween(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) {
      next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)))
    }
    row = next
  }
  return row[b.length]
}

/** From 0 to 1. Zero unless nearly all letters agree. */
function spelledAlike(a: string, b: string): number {
  const likeness = 1 - changesBetween(a, b) / Math.max(a.length, b.length)
  return Math.min(a.length, b.length) > 3 && likeness >= 0.7 ? likeness : 0
}

function wordLikeness(a: string, b: string): number {
  if (a === b) return 1
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  return short.length > 2 && long.startsWith(short) ? 0.9 : spelledAlike(a, b)
}

/** The words that `short` stands for: "usm" is made of the first letters of "us" and "musulmane". */
function abbreviated(short: string, words: string[]): number[] {
  const startingAt = (at: number, rest: string): number[] | null => {
    if (!rest) return []
    const word = words[at] ?? ''
    for (let letters = Math.min(word.length, rest.length); letters > 0; letters--) {
      if (!rest.startsWith(word.slice(0, letters))) continue
      const others = startingAt(at + 1, rest.slice(letters))
      if (others) return [at, ...others]
    }
    return null
  }
  if (short.length > 5) return []
  return words.map((_, at) => startingAt(at, short) ?? []).find((found) => found.length > 1) ?? []
}

const isShared = (word: string) => SHARED.has(word)
const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0)

interface Comparison {
  /** From 0 for different names to 1 for the same name. */
  likeness: number
  /** How much of the first name is also in the second one, from 0 to 1. */
  covered: number
}

/** `saysLittle` tells which words do not show which club it is. */
function compare(one: string, other: string, saysLittle = isShared): Comparison {
  const [a, b] = [wordsOf(one), wordsOf(other)]
  if (markOf(one) !== markOf(other) || !a.length || !b.length) return { likeness: 0, covered: 0 }

  const inA = a.map((word) => Math.max(...b.map((w) => wordLikeness(word, w))))
  const inB = b.map((word) => Math.max(...a.map((w) => wordLikeness(word, w))))
  const markAbbreviations = (words: string[], found: number[], full: string[], fullFound: number[]) =>
    words.forEach((word, i) => {
      const meant = abbreviated(word, full)
      if (meant.length) found[i] = Math.max(found[i], 0.9)
      for (const at of meant) fullFound[at] = Math.max(fullFound[at], 0.9)
    })
  markAbbreviations(a, inA, b, inB)
  markAbbreviations(b, inB, a, inA)

  // Long words say more about a team than short ones, and "United" says very little.
  const weightOf = (word: string) => word.length * (saysLittle(word) ? 0.3 : 1)
  const ownPart = (words: string[]) => words.filter((word) => !saysLittle(word)).join('')
  const shared = (words: string[], found: number[]) => sum(words.map((word, i) => weightOf(word) * found[i]))
  const [sharedA, sharedB] = [shared(a, inA), shared(b, inB)]
  const [fullA, fullB] = [sum(a.map(weightOf)), sum(b.map(weightOf))]
  const overall = (sharedA + sharedB) / (fullA + fullB)
  // One source may leave a part of the name out, or write it as one word.
  const inTheShorter = Math.max(sharedA / fullA, sharedB / fullB)
  const asOneWord = spelledAlike(ownPart(a), ownPart(b))
  return {
    likeness: Math.max((overall + inTheShorter) / 2, asOneWord),
    covered: Math.max(sharedA / fullA, asOneWord),
  }
}

/** How sure we have to be of one team, and how much the other one has to look alike. */
interface Demand {
  certain: number
  alike: number
}

/** The match that looks most like this one, if it meets the demand and nothing else comes close. */
function likeliest<T extends Teams>(match: Teams, list: T[], { certain, alike }: Demand): T | null {
  // In a derby the city is in both names, so it does not show which of its clubs these are.
  const inBoth = wordsOf(match.home_team).filter((word) => wordsOf(match.away_team).includes(word))
  const saysLittle = (word: string) => isShared(word) || inBoth.includes(word)
  const ranked = list
    .map((other) => {
      const home = compare(match.home_team, other.home_team, saysLittle).likeness
      const away = compare(match.away_team, other.away_team, saysLittle).likeness
      return { other, home, away, total: home + away }
    })
    .sort((a, b) => b.total - a.total)
  const [best, second] = ranked
  if (!best || best.total - (second?.total ?? 0) < 0.3) return null
  return Math.max(best.home, best.away) >= certain && Math.min(best.home, best.away) >= alike ? best.other : null
}

/**
 * For two bookmakers that spell names differently, as in "Olexandriya" and "Oleksandria". It only looks at matches
 * that start at about the same time, and gives up unless one of them is clearly the closest.
 */
export function closestSpelling<T extends Teams & { kickoff: string }>(wanted: Teams & { kickoff: string }, list: T[]): T | null {
  const atThatTime = list.filter((m) => timeApart(wanted, m) <= 5 * MINUTE_MS && haveSameMarks(wanted, m))
  return likeliest(wanted, atThatTime, { certain: 0.85, alike: 0.6 })
}

// ─── Finding a match ──────────────────────────────────────────────────────────

/** The names some sources use for the same place. */
const SAME_PLACE: Record<string, string> = {
  africa: 'world',
  'bosnia and herzegovina': 'bosnia',
  'bosnia and herzegovina and herzegovina': 'bosnia',
  'china pr': 'china',
  'congo dr': 'dr congo',
  czechia: 'czech republic',
  eurocups: 'world',
  europe: 'world',
  international: 'world',
  intl: 'world',
  'korea republic': 'south korea',
  'kyrgyz republic': 'kyrgyzstan',
  'north macedonia': 'macedonia',
  'republic of ireland': 'ireland',
  surinam: 'suriname',
  worldcup: 'world',
}
const placeOf = (country: string) => {
  const place = plain(country).replace(/-/g, ' ')
  return SAME_PLACE[place] ?? place
}

/** Our match in another source's list, or null when it is not there or not certain. */
export function findSameMatch<T extends RealMatch>(ours: RealMatch, list: T[]): T | null {
  const isNear = (m: T) => placeOf(m.country) === placeOf(ours.country)
  const strict = list.filter((m) => timeApart(ours, m) <= DAY_MS / 2 && haveSameTeams(ours, m))
  // No team plays twice in half a day. Without the country, the kick-off has to agree too.
  const sure = strict.filter((m) => isNear(m) || timeApart(ours, m) <= HOUR_MS)
  if (sure.length) return sure.length === 1 ? sure[0] : null
  const atThatTime = list.filter((m) => isNear(m) && timeApart(ours, m) <= 10 * MINUTE_MS)
  return likeliest(ours, atThatTime, { certain: 0.8, alike: 0.4 })
}

const VERSUS = /\s+(?:vs?\.?|x|-|–|—)\s+/i

/** The one real match that was typed in, or null when there is none or it is not certain which. */
export function findMatch<T extends Teams & { kickoff: string }>(
  typed: { name: string; match_date: string },
  matches: T[],
): T | null {
  const words = wordsOf(typed.name)
  const [home_team, away_team = ''] = typed.name.split(VERSUS)
  // Every typed word has to fit, the home team's words first and then the away team's.
  const isSame = (m: T) => {
    const home = wordsOf(m.home_team)
    const away = wordsOf(m.away_team)
    return words.some((_, i) => fits(words.slice(0, i), home) && fits(words.slice(i), away))
  }
  // A late match can fall on the next day in one time zone and not in another.
  const daysApart = (m: T) => Math.abs(Date.parse(m.kickoff.slice(0, 10)) - Date.parse(typed.match_date)) / DAY_MS
  const near = matches.filter((m) => daysApart(m) <= 1 && haveSameMarks({ home_team, away_team }, m) && isSame(m))
  const sameDay = near.filter((m) => daysApart(m) === 0)
  const found = sameDay.length ? sameDay : near
  if (found.length || !away_team) return found.length === 1 ? found[0] : null

  // The time and the country are not known here, so this has to be surer than findSameMatch.
  const likely = likeliest({ home_team, away_team }, matches.filter((m) => daysApart(m) === 0), { certain: 0.9, alike: 0.5 })
  // "Al Ahli Tripoli" is not the "Al Ahli" of another country: the word that is missing tells them apart.
  const isAnother = (name: string, real: string) =>
    wordsOf(real).every(isShared) && compare(name, real).covered < 0.75
  return likely && !isAnother(home_team, likely.home_team) && !isAnother(away_team, likely.away_team) ? likely : null
}
