// The bets a ticket can have, apart from the draw: how to read their odds, how likely they are, and whether
// they won. All of them count the score after 90 minutes.

/** One kind of bet can be used once in a ticket, so tickets are a mix. */
export type Kind = 'win' | 'double chance' | 'goals' | 'team goals' | 'both score' | 'handicap'

interface BetInfo {
  kind: Kind
  /** What to choose at the bookmaker. */
  label: (home: string, away: string) => string
  hasWon: (home: number, away: number) => boolean
  /** Corrects the bookmakers' fair chance: an intercept and a slope. */
  correction: [number, number]
}

/**
 * Likely outcomes happen a bit more often than the fair chance says, and unlikely ones a bit less. On 50,000 old
 * matches this was so for every bet. The first two were tested with real odds, and the others with chances
 * calculated from the odds for the result and for 2.5 goals. So those get no advantage on average.
 */
const WIN: [number, number] = [0.056, 1.125]
const DOUBLE_CHANCE: [number, number] = [-0.074, 1.114]
const OVER: [number, number] = [-0.05, 1.046]
const UNDER: [number, number] = [-0.083, 1.093]
const TEAM_GOALS: [number, number] = [-0.153, 1.135]
const BOTH_SCORE: [number, number] = [0, 1]
const HANDICAP: [number, number] = [-0.109, 1.075]

export const BETS = {
  home: { kind: 'win', label: (h) => `${h} to win`, hasWon: (h, a) => h > a, correction: WIN },
  away: { kind: 'win', label: (_, a) => `${a} to win`, hasWon: (h, a) => a > h, correction: WIN },
  home_draw: { kind: 'double chance', label: (h) => `${h} or draw`, hasWon: (h, a) => h >= a, correction: DOUBLE_CHANCE },
  draw_away: { kind: 'double chance', label: (_, a) => `${a} or draw`, hasWon: (h, a) => a >= h, correction: DOUBLE_CHANCE },
  home_away: { kind: 'double chance', label: (h, a) => `${h} or ${a}, no draw`, hasWon: (h, a) => h !== a, correction: DOUBLE_CHANCE },
  'over_1.5': { kind: 'goals', label: () => 'Over 1.5 goals', hasWon: (h, a) => h + a > 1, correction: OVER },
  'over_2.5': { kind: 'goals', label: () => 'Over 2.5 goals', hasWon: (h, a) => h + a > 2, correction: OVER },
  // No longer used for new tickets, because the owner does not want under bets. Earlier tickets still have it.
  'under_3.5': { kind: 'goals', label: () => 'Under 3.5 goals', hasWon: (h, a) => h + a < 4, correction: UNDER },
  home_scores: { kind: 'team goals', label: (h) => `${h} over 0.5 goals`, hasWon: (h) => h > 0, correction: TEAM_GOALS },
  away_scores: { kind: 'team goals', label: (_, a) => `${a} over 0.5 goals`, hasWon: (_, a) => a > 0, correction: TEAM_GOALS },
  both_score: { kind: 'both score', label: () => 'Both teams to score', hasWon: (h, a) => h > 0 && a > 0, correction: BOTH_SCORE },
  'home_-1.5': { kind: 'handicap', label: (h) => `${h} handicap −1.5`, hasWon: (h, a) => h - a > 1, correction: HANDICAP },
  'home_+1.5': { kind: 'handicap', label: (h) => `${h} handicap +1.5`, hasWon: (h, a) => a - h < 2, correction: HANDICAP },
  'away_-1.5': { kind: 'handicap', label: (_, a) => `${a} handicap −1.5`, hasWon: (h, a) => a - h > 1, correction: HANDICAP },
  'away_+1.5': { kind: 'handicap', label: (_, a) => `${a} handicap +1.5`, hasWon: (h, a) => h - a < 2, correction: HANDICAP },
} satisfies Record<string, BetInfo>

export type Bet = keyof typeof BETS

export const betInfo = (bet: Bet): BetInfo => BETS[bet]

/** What a handicap means, for people who do not know it. */
export function betHint(bet: Bet): string | null {
  if (bet.endsWith('-1.5')) return 'Has to win by 2 goals or more'
  if (bet.endsWith('+1.5')) return 'Must not lose by 2 goals or more'
  return null
}

/** How likely a bet is, from the bookmakers' fair chance. */
export function betChance(bet: Bet, fair: number): number {
  const [intercept, slope] = betInfo(bet).correction
  const p = Math.min(0.98, Math.max(0.02, fair))
  return 1 / (1 + Math.exp(-(intercept + slope * Math.log(p / (1 - p)))))
}

export interface BetPrice {
  bet: Bet
  odds: number
  /** The chance without the bookmakers' profit margin. */
  fair: number
}

// ─── Reading KickoffAPI's odds ────────────────────────────────────────────────

export interface OddsRow {
  betTypeId: number
  values: Array<{ value: string; odd: string }>
}

/**
 * The outcomes that belong together, with their names at KickoffAPI, and which of our bets each one is.
 * `sum` is how many of them win: with a double chance it is always two of the three.
 *
 * A handicap line is always the home team's. So "Away -1.5" is the other side of "Home -1.5", which gives
 * the away team a lead of 1.5 goals.
 */
const GROUPS: Array<{ type: number; sum: number; outcomes: Array<[name: string, bet: Bet | null]> }> = [
  { type: 12, sum: 2, outcomes: [['Home/Draw', 'home_draw'], ['Draw/Away', 'draw_away'], ['Home/Away', 'home_away']] },
  { type: 5, sum: 1, outcomes: [['Over 1.5', 'over_1.5'], ['Under 1.5', null]] },
  { type: 5, sum: 1, outcomes: [['Over 2.5', 'over_2.5'], ['Under 2.5', null]] },
  { type: 16, sum: 1, outcomes: [['Over 0.5', 'home_scores'], ['Under 0.5', null]] },
  { type: 17, sum: 1, outcomes: [['Over 0.5', 'away_scores'], ['Under 0.5', null]] },
  { type: 8, sum: 1, outcomes: [['Yes', 'both_score'], ['No', null]] },
  { type: 4, sum: 1, outcomes: [['Home -1.5', 'home_-1.5'], ['Away -1.5', 'away_+1.5']] },
  { type: 4, sum: 1, outcomes: [['Home +1.5', 'home_+1.5'], ['Away +1.5', 'away_-1.5']] },
]
const MIN_BOOKMAKERS = 3

const median = (numbers: number[]) => {
  const sorted = [...numbers].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

/** The middle price of every bet that enough bookmakers have. */
export function readBets(rows: OddsRow[]): BetPrice[] {
  return GROUPS.flatMap(({ type, sum, outcomes }) => {
    const complete = rows.flatMap((row) => {
      if (row.betTypeId !== type) return []
      const odds = outcomes.map(([name]) => Number(row.values?.find((v) => v.value === name)?.odd))
      const total = odds.reduce((t, o) => t + 1 / o, 0) / sum
      // A total far from 1 means a typo or a stale price.
      return odds.every((o) => o > 1) && total >= 0.98 && total <= 1.25 ? [{ odds, total }] : []
    })
    if (complete.length < MIN_BOOKMAKERS) return []
    return outcomes.flatMap(([, bet], i) =>
      bet
        ? [{
            bet,
            odds: Math.round(100 * median(complete.map((c) => c.odds[i]))) / 100,
            fair: Math.round(1e4 * median(complete.map((c) => 1 / c.odds[i] / c.total))) / 1e4,
          }]
        : [],
    )
  })
}
