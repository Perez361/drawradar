// The correct score we tip for the Best 3: 0-0 or 1-1.
//
// What decides between the two is how many goals a league usually has. In 170,000 results from 71 leagues,
// more draws ended 0-0 below about 2 goals per match, and more ended 1-1 above that. The odds of the single
// match add nothing: even the matches with the highest draw chance end 1-1 more often than 0-0, unless they
// are played in a league with few goals.
//
// The tip is right in about 1 of 6 matches, because most picks are no draw at all.

/** Only the Best 3 get a tip. */
export const TIPPED_PICKS = 3

export interface ScoreTip {
  /** 0 means 0-0, and 1 means 1-1. */
  goals: 0 | 1
  /** Chance of exactly this score after 90 minutes, 0-1. */
  chance: number
}

/** The average number of goals per match, and how many matches are behind it. */
export interface GoalAverage {
  goals: number
  matches: number
}

/** What we knew about a league before, corrected by the goals in each of our own results. */
export function goalsPerMatch(before: GoalAverage, results: number[]): number {
  const scored = results.reduce((sum, goals) => sum + goals, 0)
  return (before.goals * before.matches + scored) / (before.matches + results.length)
}

/** The likelier of the two scores, for a match with this draw chance in a league with this many goals. */
export function tipScore(drawChance: number, goals: number): ScoreTip {
  // How often a draw ends 0-0, 1-1 or higher, which is the 1.
  const zeroZero = Math.exp(1.279 - 1.629 * (goals - 2))
  const oneOne = Math.exp(1.233 - 0.832 * (goals - 2))
  const all = zeroZero + oneOne + 1
  return zeroZero > oneOne
    ? { goals: 0, chance: (drawChance * zeroZero) / all }
    : { goals: 1, chance: (drawChance * oneOne) / all }
}
