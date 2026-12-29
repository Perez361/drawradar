// The draw model.
//
// Tested on 176,000 real matches (2010-2026), always predicting matches the model had not
// seen. The bookmakers' draw price was the best predictor. Form, head-to-head, goals, team
// draw rates and machine learning on all of them together added nothing on top of it.
//
// So the model is small on purpose:
//
//   chance of a draw = the bookmakers' fair chance of a draw
//                      + a correction learned from finished matches (intercept and slope)
//                      + a small nudge for leagues that draw more or less than their odds say
//
// This file has no database or network code, so it can be tested on its own.

// ─── Types ────────────────────────────────────────────────────────────────────

export interface LeagueHabit {
  /** Nudge in log-odds. Positive means the league draws more often than its odds say. */
  shift: number
  /** How much evidence is behind the nudge. More evidence makes it slower to change. */
  weight: number
}

export interface DrawModel {
  intercept: number
  slope: number
  leagues: Record<string, LeagueHabit>
}

export interface PricedMatch {
  league: string
  /** The bookmakers' fair chance of a draw before the match, 0-1. */
  fairDraw: number
  /** Null when the match has no result. Its odds still show what bookmakers expect of the league. */
  isDraw: boolean | null
}

/** Real results of a league from before we had its odds. */
export interface PastResults {
  draws: number
  matches: number
}

export interface BookPrice {
  home: number
  draw: number
  away: number
}

export interface MarketPrice extends BookPrice {
  /** Fair chances with the bookmakers' margin removed. They add up to 1. */
  fairHome: number
  fairDraw: number
  fairAway: number
  books: number
}

// ─── Settings ─────────────────────────────────────────────────────────────────

/** The starting model counts as this many matches of experience when it learns from new ones. */
const BASELINE_MATCHES = 3000

/** Average information per match in the historical data, for [1, x] with x = logit(fair) + 1. */
const INFO = { aa: 0.1921, ab: 0.0002, bb: 0.0072 }

/** A league starts with no nudge and needs a lot of evidence to earn one. */
const NEW_LEAGUE_WEIGHT = 300

/** How much the matches of one league differ in their chance of a draw, as a variance in log-odds. */
const VARIANCE_IN_LEAGUE = 0.03

// ─── Small maths helpers ──────────────────────────────────────────────────────

const logit = (p: number) => Math.log(p / (1 - p))
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z))
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const round = (v: number, digits: number) => Math.round(v * 10 ** digits) / 10 ** digits

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

// ─── Bookmaker prices → fair chances ──────────────────────────────────────────

/**
 * Combines several bookmakers into one market price. Each bookmaker's margin is removed
 * first, then the middle value is taken so one odd price cannot distort the result.
 */
export function combineBookmakers(prices: BookPrice[], minBooks = 1): MarketPrice | null {
  const fair = prices.flatMap((p) => {
    if (!(p.home > 1 && p.draw > 1 && p.away > 1)) return []
    const total = 1 / p.home + 1 / p.draw + 1 / p.away
    // A total far from 1 means a typo or a stale price.
    if (total < 0.98 || total > 1.25) return []
    return [{ ...p, h: 1 / p.home / total, d: 1 / p.draw / total, a: 1 / p.away / total }]
  })
  if (fair.length < Math.max(1, minBooks)) return null

  const h = median(fair.map((f) => f.h))
  const d = median(fair.map((f) => f.d))
  const a = median(fair.map((f) => f.a))
  const sum = h + d + a
  return {
    home: round(median(fair.map((f) => f.home)), 2),
    draw: round(median(fair.map((f) => f.draw)), 2),
    away: round(median(fair.map((f) => f.away)), 2),
    fairHome: h / sum,
    fairDraw: d / sum,
    fairAway: a / sum,
    books: fair.length,
  }
}

// ─── Predict ──────────────────────────────────────────────────────────────────

function score(model: DrawModel, fairDraw: number, league: string): number {
  const x = logit(clamp(fairDraw, 0.01, 0.95)) + 1
  return model.intercept + model.slope * x + (model.leagues[league]?.shift ?? 0)
}

/** Chance of a draw after 90 minutes, 0-1. */
export function predictDraw(model: DrawModel, fairDraw: number, league: string): number {
  return clamp(sigmoid(score(model, fairDraw, league)), 0.01, 0.95)
}

/** Odds from one bookmaker. Sometimes only the draw odds are known. */
export interface KnownOdds {
  home: number | null
  draw: number
  away: number | null
}

/** SportyBet's draw odds were about this much lower than fair ones on 26 December 2026. */
const USUAL_MARGIN = 0.05

/**
 * The chance from one bookmaker's odds when the league is not known, or null if the odds cannot be
 * right. The draw odds alone are nearly as good: over 131,000 past matches, the chance was off by
 * half a point on average, and the 10 best of a day ended in a draw just as often.
 */
export function chanceFromOdds(
  model: Pick<DrawModel, 'intercept' | 'slope'>,
  { home, draw, away }: KnownOdds,
): number | null {
  const isFull = home !== null && away !== null
  const fairDraw = isFull ? combineBookmakers([{ home, draw, away }])?.fairDraw : 1 / draw / (1 + USUAL_MARGIN)
  return fairDraw && draw > 1 ? predictDraw({ ...model, leagues: {} }, fairDraw, '') : null
}

// ─── Learn ────────────────────────────────────────────────────────────────────

/**
 * A league's first nudge, from its past results. If its matches ended in a draw more often than its odds
 * now expect, it starts with a small plus. In a test with old seasons the
 * Best 3 gained about half a point.
 */
function firstHabit(past: PastResults, expected: number[]): LeagueHabit {
  const rate = past.draws / past.matches
  const surprise = logit(rate) - expected.reduce((sum, z) => sum + z, 0) / expected.length
  const evidence = 1 / (1 / (past.matches * rate * (1 - rate)) + VARIANCE_IN_LEAGUE / expected.length)
  const weight = NEW_LEAGUE_WEIGHT + evidence
  return { shift: (surprise * evidence) / weight, weight }
}

/**
 * Re-learns the model from finished matches, starting from the historical baseline.
 * With few matches it barely moves. With thousands, its own results take over.
 *
 * It always restarts from the baseline and re-reads every match, so running it twice
 * gives the same answer and mistakes cannot build up over time.
 */
export function learn(baseline: DrawModel, matches: PricedMatch[], past: Record<string, PastResults> = {}): DrawModel {
  const rows = matches
    .filter((m) => m.isDraw !== null)
    .map((m) => ({ x: logit(clamp(m.fairDraw, 0.01, 0.95)) + 1, y: m.isDraw ? 1 : 0, league: m.league }))

  const expected = new Map<string, number[]>()
  for (const { league, fairDraw } of matches) {
    if (league in past) expected.set(league, [...(expected.get(league) ?? []), score({ ...baseline, leagues: {} }, fairDraw, league)])
  }
  const firstHabits = new Map([...expected].map(([id, scores]) => [id, firstHabit(past[id], scores)]))

  let a = baseline.intercept
  let b = baseline.slope
  const start = (id: string): LeagueHabit =>
    baseline.leagues[id] ?? firstHabits.get(id) ?? { shift: 0, weight: NEW_LEAGUE_WEIGHT }
  const shift = new Map([...firstHabits.keys()].map((id) => [id, start(id).shift]))
  for (const r of rows) if (!shift.has(r.league)) shift.set(r.league, start(r.league).shift)

  const evidence = new Map<string, number>()
  for (let pass = 0; pass < 12; pass++) {
    // Overall correction, holding the league nudges fixed.
    let ga = -BASELINE_MATCHES * (INFO.aa * (a - baseline.intercept) + INFO.ab * (b - baseline.slope))
    let gb = -BASELINE_MATCHES * (INFO.ab * (a - baseline.intercept) + INFO.bb * (b - baseline.slope))
    let haa = BASELINE_MATCHES * INFO.aa
    let hab = BASELINE_MATCHES * INFO.ab
    let hbb = BASELINE_MATCHES * INFO.bb
    for (const r of rows) {
      const p = sigmoid(a + b * r.x + shift.get(r.league)!)
      const w = p * (1 - p)
      ga += r.y - p
      gb += (r.y - p) * r.x
      haa += w
      hab += w * r.x
      hbb += w * r.x * r.x
    }
    const det = haa * hbb - hab * hab
    const da = (hbb * ga - hab * gb) / det
    const db = (haa * gb - hab * ga) / det
    a += da
    b += db

    // Each league's nudge, holding the overall correction fixed.
    const grad = new Map<string, number>()
    const info = new Map<string, number>()
    for (const r of rows) {
      const p = sigmoid(a + b * r.x + shift.get(r.league)!)
      grad.set(r.league, (grad.get(r.league) ?? 0) + r.y - p)
      info.set(r.league, (info.get(r.league) ?? 0) + p * (1 - p))
    }
    let moved = Math.abs(da) + Math.abs(db)
    for (const [id, current] of shift) {
      const s = start(id)
      const step = ((grad.get(id) ?? 0) - s.weight * (current - s.shift)) / ((info.get(id) ?? 0) + s.weight)
      shift.set(id, current + step)
      evidence.set(id, info.get(id) ?? 0)
      moved = Math.max(moved, Math.abs(step))
    }
    if (moved < 1e-7) break
  }

  const leagues: Record<string, LeagueHabit> = { ...baseline.leagues }
  for (const [id, value] of shift) {
    leagues[id] = { shift: round(value, 5), weight: round(start(id).weight + (evidence.get(id) ?? 0), 1) }
  }
  return { intercept: round(a, 6), slope: round(b, 6), leagues }
}
