// Chooses the day's picks. The top 10 is ranked, so Best 5 is ranks 1-5 and Best 3 is ranks 1-3.

export const TIERS = [3, 5, 10] as const
export const MAX_PICKS = 10

/**
 * An average match ends in a draw 26% of the time. Anything below that is not worth picking,
 * so a quiet day can have fewer than 10 picks. In tests, forcing 10 picks on quiet days cut
 * the hit rate from 30.5% to 28.4%.
 */
export const MIN_DRAW_CHANCE = 0.26

/**
 * How many picks can come from one league. If the odds of a whole league are off, this keeps it from
 * filling the list. On 2,165 past match days the Best 3 were just as good with it, and the Top 10 lost 0.2
 * points. Allowing only 1 per league cost the Best 3 a point.
 */
const MAX_PER_LEAGUE = 3
const MAX_PER_LEAGUE_IN_BEST_3 = 2

export interface Candidate {
  id: string
  league: string
  kickoff: string
  drawChance: number
  /** True when its result will cost a request. */
  isCostly?: boolean
}

export interface CurrentPick {
  id: string
  league: string
  kickoff: string
  rank: number
  isCostly?: boolean
}

export interface Choice {
  picks: Array<{ id: string; rank: number }>
  /** Earlier picks that were beaten by better ones before their match started. */
  dropped: string[]
}

/**
 * Picks the matches most likely to end in a draw.
 *
 * Once a picked match kicks off, that pick and its rank are locked. This keeps the track
 * record honest, because a pick can never be swapped after its match has started.
 *
 * At most `maxCostly` of them are costly, so that every pick can get its result. A league that has
 * enough picks is skipped, even if that means fewer than 10.
 */
export function choosePicks(
  candidates: Candidate[],
  current: CurrentPick[],
  now: Date,
  maxCostly = MAX_PICKS,
): Choice {
  const started = (kickoff: string) => new Date(kickoff).getTime() <= now.getTime()

  const locked = current.filter((p) => started(p.kickoff))
  const lockedIds = new Set(locked.map((p) => p.id))
  const takenRanks = new Set(locked.map((p) => p.rank))

  const openRanks = Array.from({ length: MAX_PICKS }, (_, i) => i + 1).filter((r) => !takenRanks.has(r))
  const likeliest = candidates
    .filter((c) => !started(c.kickoff) && !lockedIds.has(c.id) && c.drawChance >= MIN_DRAW_CHANCE)
    .sort((a, b) => b.drawChance - a.drawChance || a.id.localeCompare(b.id))
  const costlyLeft = Math.max(0, maxCostly - locked.filter((p) => p.isCostly).length)
  const tooCostly = new Set(likeliest.filter((c) => c.isCostly).slice(costlyLeft))
  const left = likeliest.filter((c) => !tooCostly.has(c))

  const chosen: Array<{ id: string; league: string; rank: number }> = locked.map(({ id, league, rank }) => ({ id, league, rank }))
  const isFull = (league: string, rank: number) => {
    const same = chosen.filter((p) => p.league === league)
    return same.length >= MAX_PER_LEAGUE || (rank <= 3 && same.filter((p) => p.rank <= 3).length >= MAX_PER_LEAGUE_IN_BEST_3)
  }
  for (const rank of openRanks) {
    const next = left.findIndex((c) => !isFull(c.league, rank))
    // Without another league for the Best 3, the ranks after it can still be filled.
    if (next >= 0) chosen.push({ ...left.splice(next, 1)[0], rank })
  }

  const picks = chosen.filter((p) => !lockedIds.has(p.id)).map(({ id, rank }) => ({ id, rank }))
  const kept = new Set([...lockedIds, ...picks.map((p) => p.id)])
  return { picks, dropped: current.filter((p) => !kept.has(p.id)).map((p) => p.id) }
}
